use crate::cache::decode_readonly;
use fast_image_resize::images::Image;
use fast_image_resize::{FilterType, PixelType, ResizeAlg, ResizeOptions, Resizer};
use serde::{Deserialize, Serialize};
use std::path::Path;

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NegativeAnalysis {
    /// Sampled film base / orange mask color in sRGB [0..1]
    pub base_rgb: [f64; 3],
    /// Low optical density percentile (near Dmin, mapped toward positive black)
    pub d_low: [f64; 3],
    /// High optical density percentile (near Dmax, mapped toward positive white)
    pub d_high: [f64; 3],
}

/// Standard IEC 61966-2-1 sRGB -> linear light conversion
#[inline]
pub fn srgb_to_linear(v: f64) -> f64 {
    let x = v.clamp(0.0, 1.0);
    if x <= 0.04045 {
        x / 12.92
    } else {
        ((x + 0.055) / 1.055).powf(2.4)
    }
}

/// Evaluates one channel of a color/BW negative using optical density inversion:
/// D = -log10(T / T_base), then normalized by [d_low + black_offset, d_high],
/// shaped with paper contrast gamma and optional smooth highlight shoulder roll-off.
#[inline]
pub fn eval_negative_channel(
    raw_srgb: f64,
    base_srgb: f64,
    d_low: f64,
    d_high: f64,
    gamma: f64,
    black_offset: f64,
    highlight_roll: f64,
) -> f64 {
    let lin = srgb_to_linear(raw_srgb).max(1e-5);
    let base_lin = srgb_to_linear(base_srgb).max(1e-4);
    let transmittance = (lin / base_lin).clamp(1e-4, 2.0);
    let density = -transmittance.log10();

    let span = (d_high - d_low).max(0.08);
    let low = d_low + black_offset;
    let mut u = ((density - low) / span).clamp(0.0, 1.0);

    let g = gamma.clamp(0.55, 1.8);
    u = u.powf(g);

    let roll = (highlight_roll / 100.0).clamp(0.0, 1.0);
    if roll > 0.01 && u > 0.72 {
        let t = (u - 0.72) / 0.28;
        let shoulder = 1.0 - (1.0 - t).powf(1.0 + roll * 1.45);
        u = 0.72 + 0.28 * shoulder;
    }

    u.clamp(0.0, 1.0)
}

fn percentile_sorted(sorted: &[f64], q: f64) -> f64 {
    if sorted.is_empty() {
        return 0.0;
    }
    let idx = ((sorted.len() - 1) as f64 * q.clamp(0.0, 1.0)).round() as usize;
    sorted[idx.min(sorted.len() - 1)]
}

/// Samples a 7x7 median RGB directly from the original scan at normalized display coordinates
/// (nx, ny) in [0..1], inverse-mapping display rotation (0/90/180/270) back to raw image coords.
/// Avoids browser canvas CORS/taint errors and suppresses film-grain noise.
pub fn sample_base_at_normalized(
    image_path: &Path,
    nx: f64,
    ny: f64,
    rotation_deg: i64,
) -> Result<[f64; 3], String> {
    let img = decode_readonly(image_path)?;
    let rgb = img.to_rgb8();
    let (w, h) = rgb.dimensions();
    if w == 0 || h == 0 {
        return Err("图像尺寸无效".to_string());
    }

    let dx = nx.clamp(0.0, 0.9999);
    let dy = ny.clamp(0.0, 0.9999);
    let rot = rotation_deg.rem_euclid(360);
    let (ux, uy) = match rot {
        90 => (dy, 1.0 - dx),
        180 => (1.0 - dx, 1.0 - dy),
        270 => (1.0 - dy, dx),
        _ => (dx, dy),
    };

    let cx = (ux * w as f64).floor() as i64;
    let cy = (uy * h as f64).floor() as i64;

    let mut rs = Vec::with_capacity(49);
    let mut gs = Vec::with_capacity(49);
    let mut bs = Vec::with_capacity(49);

    for oy in -3..=3 {
        for ox in -3..=3 {
            let px = (cx + ox).clamp(0, w as i64 - 1) as u32;
            let py = (cy + oy).clamp(0, h as i64 - 1) as u32;
            let p = rgb.get_pixel(px, py).0;
            rs.push(p[0] as f64 / 255.0);
            gs.push(p[1] as f64 / 255.0);
            bs.push(p[2] as f64 / 255.0);
        }
    }

    rs.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
    gs.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
    bs.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));

    Ok([
        percentile_sorted(&rs, 0.5).clamp(0.15, 0.99),
        percentile_sorted(&gs, 0.5).clamp(0.15, 0.99),
        percentile_sorted(&bs, 0.5).clamp(0.15, 0.99),
    ])
}

/// Analyzes a film negative scan to estimate its orange-mask film base RGB
/// and per-channel optical density bounds (Dmin / Dmax).
pub fn analyze_negative_scan(
    image_path: &Path,
    manual_base_rgb: Option<[f64; 3]>,
) -> Result<NegativeAnalysis, String> {
    let img = decode_readonly(image_path)?;
    let rgb_full = img.to_rgb8();
    let (ow, oh) = rgb_full.dimensions();
    if ow < 4 || oh < 4 {
        return Err("图像尺寸过小，无法分析负片色罩".to_string());
    }

    let max_edge = 320u32;
    let rgb = if ow > max_edge || oh > max_edge {
        let scale = max_edge as f32 / ow.max(oh) as f32;
        let nw = ((ow as f32 * scale).round() as u32).max(4);
        let nh = ((oh as f32 * scale).round() as u32).max(4);
        let src = Image::from_vec_u8(ow, oh, rgb_full.into_raw(), PixelType::U8x3)
            .map_err(|e| format!("图像缓冲创建失败: {e}"))?;
        let mut dst = Image::new(nw, nh, PixelType::U8x3);
        let mut resizer = Resizer::new();
        let opts = ResizeOptions::new().resize_alg(ResizeAlg::Convolution(FilterType::Bilinear));
        resizer
            .resize(&src, &mut dst, &opts)
            .map_err(|e| format!("分析缩图失败: {e}"))?;
        image::RgbImage::from_raw(nw, nh, dst.into_vec())
            .ok_or_else(|| "重建分析图像失败".to_string())?
    } else {
        rgb_full
    };

    let (w, h) = rgb.dimensions();

    let base_rgb = if let Some(manual) = manual_base_rgb {
        [
            manual[0].clamp(0.15, 0.99),
            manual[1].clamp(0.15, 0.99),
            manual[2].clamp(0.15, 0.99),
        ]
    } else {
        // Sample bright unexposed film-base pixels while excluding pure-white lightbox leak
        // and pure-black scanner borders so orange mask is preserved accurately.
        let mx = (w as f64 * 0.04).round() as u32;
        let my = (h as f64 * 0.04).round() as u32;
        let mut rs = Vec::new();
        let mut gs = Vec::new();
        let mut bs = Vec::new();
        let mut all_rs = Vec::new();
        let mut all_gs = Vec::new();
        let mut all_bs = Vec::new();
        for y in my..(h.saturating_sub(my).max(my + 1)) {
            for x in mx..(w.saturating_sub(mx).max(mx + 1)) {
                let p = rgb.get_pixel(x, y).0;
                let r = p[0] as f64 / 255.0;
                let g = p[1] as f64 / 255.0;
                let b = p[2] as f64 / 255.0;
                all_rs.push(r);
                all_gs.push(g);
                all_bs.push(b);

                let is_white_leak = r > 0.97 && g > 0.97 && b > 0.97;
                let is_black_border = r < 0.05 && g < 0.05 && b < 0.05;
                if !is_white_leak && !is_black_border {
                    rs.push(r);
                    gs.push(g);
                    bs.push(b);
                }
            }
        }
        let (use_r, use_g, use_b) = if rs.len() >= 120 {
            (&mut rs, &mut gs, &mut bs)
        } else {
            (&mut all_rs, &mut all_gs, &mut all_bs)
        };
        use_r.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
        use_g.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
        use_b.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
        [
            percentile_sorted(use_r, 0.985).clamp(0.15, 0.99),
            percentile_sorted(use_g, 0.985).clamp(0.15, 0.99),
            percentile_sorted(use_b, 0.985).clamp(0.15, 0.99),
        ]
    };

    let base_lin = [
        srgb_to_linear(base_rgb[0]).max(1e-4),
        srgb_to_linear(base_rgb[1]).max(1e-4),
        srgb_to_linear(base_rgb[2]).max(1e-4),
    ];

    // Measure optical density distribution on center 88%, skipping white leaks and black borders
    let cx = (w as f64 * 0.06).round() as u32;
    let cy = (h as f64 * 0.06).round() as u32;
    let mut dr = Vec::new();
    let mut dg = Vec::new();
    let mut db = Vec::new();
    for y in cy..(h.saturating_sub(cy).max(cy + 1)) {
        for x in cx..(w.saturating_sub(cx).max(cx + 1)) {
            let p = rgb.get_pixel(x, y).0;
            let r = p[0] as f64 / 255.0;
            let g = p[1] as f64 / 255.0;
            let b = p[2] as f64 / 255.0;
            if (r > 0.97 && g > 0.97 && b > 0.97) || (r < 0.05 && g < 0.05 && b < 0.05) {
                continue;
            }
            let lr = srgb_to_linear(r).max(1e-5);
            let lg = srgb_to_linear(g).max(1e-5);
            let lb = srgb_to_linear(b).max(1e-5);
            dr.push(-((lr / base_lin[0]).clamp(1e-4, 2.0)).log10());
            dg.push(-((lg / base_lin[1]).clamp(1e-4, 2.0)).log10());
            db.push(-((lb / base_lin[2]).clamp(1e-4, 2.0)).log10());
        }
    }

    dr.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
    dg.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
    db.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));

    let low_r = percentile_sorted(&dr, 0.015);
    let low_g = percentile_sorted(&dg, 0.015);
    let low_b = percentile_sorted(&db, 0.015);
    let high_r = percentile_sorted(&dr, 0.985).max(low_r + 0.12);
    let high_g = percentile_sorted(&dg, 0.985).max(low_g + 0.12);
    let high_b = percentile_sorted(&db, 0.985).max(low_b + 0.12);

    Ok(NegativeAnalysis {
        base_rgb,
        d_low: [low_r, low_g, low_b],
        d_high: [high_r, high_g, high_b],
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{Rgb, RgbImage};

    fn linear_to_srgb(l: f64) -> f64 {
        let x = l.clamp(0.0, 1.0);
        if x <= 0.0031308 {
            12.92 * x
        } else {
            1.055 * x.powf(1.0 / 2.4) - 0.055
        }
    }

    fn encode_neg_pixel(base_lin: [f64; 3], target_pos: [f64; 3], d_max: f64) -> Rgb<u8> {
        let r_lin = base_lin[0] * 10.0_f64.powf(-target_pos[0] * d_max);
        let g_lin = base_lin[1] * 10.0_f64.powf(-target_pos[1] * d_max);
        let b_lin = base_lin[2] * 10.0_f64.powf(-target_pos[2] * d_max);
        Rgb([
            (linear_to_srgb(r_lin) * 255.0).round().clamp(0.0, 255.0) as u8,
            (linear_to_srgb(g_lin) * 255.0).round().clamp(0.0, 255.0) as u8,
            (linear_to_srgb(b_lin) * 255.0).round().clamp(0.0, 255.0) as u8,
        ])
    }

    fn invert_rgb(px: Rgb<u8>, analysis: &NegativeAnalysis) -> [f64; 3] {
        [
            eval_negative_channel(
                px.0[0] as f64 / 255.0,
                analysis.base_rgb[0],
                analysis.d_low[0],
                analysis.d_high[0],
                1.0,
                0.0,
                0.0,
            ),
            eval_negative_channel(
                px.0[1] as f64 / 255.0,
                analysis.base_rgb[1],
                analysis.d_low[1],
                analysis.d_high[1],
                1.0,
                0.0,
                0.0,
            ),
            eval_negative_channel(
                px.0[2] as f64 / 255.0,
                analysis.base_rgb[2],
                analysis.d_low[2],
                analysis.d_high[2],
                1.0,
                0.0,
                0.0,
            ),
        ]
    }

    #[test]
    fn orange_mask_base_maps_to_black_and_dense_highlights_invert_monotonically() {
        let base_r = 0.86;
        let base_g = 0.56;
        let base_b = 0.34;
        let d_low = 0.0;
        let d_high = 1.2;

        let pos_base_r = eval_negative_channel(base_r, base_r, d_low, d_high, 1.0, 0.0, 30.0);
        let pos_base_g = eval_negative_channel(base_g, base_g, d_low, d_high, 1.0, 0.0, 30.0);
        let pos_base_b = eval_negative_channel(base_b, base_b, d_low, d_high, 1.0, 0.0, 30.0);

        assert!(pos_base_r < 0.02);
        assert!(pos_base_g < 0.02);
        assert!(pos_base_b < 0.02);

        let mid = eval_negative_channel(0.45, base_r, d_low, d_high, 1.0, 0.0, 30.0);
        let dense = eval_negative_channel(0.18, base_r, d_low, d_high, 1.0, 0.0, 30.0);
        assert!(mid > pos_base_r);
        assert!(dense > mid);
        assert!(dense <= 1.0);
    }

    #[test]
    fn synthetic_kodak_negative_with_white_lightbox_leak_recovers_accurate_colors() {
        let base_srgb = [218.0 / 255.0, 142.0 / 255.0, 88.0 / 255.0];
        let base_lin = [
            srgb_to_linear(base_srgb[0]),
            srgb_to_linear(base_srgb[1]),
            srgb_to_linear(base_srgb[2]),
        ];
        let d_max = 1.2;

        let mut img = RgbImage::from_pixel(200, 200, Rgb([218, 142, 88]));
        // 10% outermost pure-white lightbox leak border
        for y in 0..200u32 {
            for x in 0..200u32 {
                if !(20..180).contains(&x) || !(20..180).contains(&y) {
                    img.put_pixel(x, y, Rgb([255, 255, 255]));
                }
            }
        }
        // Center patches: black, neutral gray, white, red, green, blue
        let patches: [(u32, u32, [f64; 3]); 6] = [
            (40, 40, [0.02, 0.02, 0.02]),
            (100, 40, [0.50, 0.50, 0.50]),
            (40, 100, [0.95, 0.95, 0.95]),
            (100, 100, [0.85, 0.15, 0.15]),
            (40, 140, [0.15, 0.85, 0.15]),
            (100, 140, [0.15, 0.15, 0.85]),
        ];
        for (px, py, target) in patches {
            let enc = encode_neg_pixel(base_lin, target, d_max);
            for dy in 0..38u32 {
                for dx in 0..56u32 {
                    img.put_pixel(px + dx, py + dy, enc);
                }
            }
        }

        let tmp = std::env::temp_dir().join("flimini_test_synthetic_neg.png");
        img.save(&tmp).unwrap();

        let analysis = analyze_negative_scan(&tmp, None).unwrap();
        println!("AUTO ANALYSIS: {:?}", analysis);

        assert!((analysis.base_rgb[0] - base_srgb[0]).abs() < 0.06);
        assert!((analysis.base_rgb[1] - base_srgb[1]).abs() < 0.06);
        assert!((analysis.base_rgb[2] - base_srgb[2]).abs() < 0.06);

        let gray_px = encode_neg_pixel(base_lin, [0.5, 0.5, 0.5], d_max);
        let gray_out = invert_rgb(gray_px, &analysis);
        println!("GRAY OUT: {:?}", gray_out);
        assert!((gray_out[0] - gray_out[1]).abs() < 0.06);
        assert!((gray_out[1] - gray_out[2]).abs() < 0.06);

        let red_out = invert_rgb(encode_neg_pixel(base_lin, [0.85, 0.15, 0.15], d_max), &analysis);
        let green_out = invert_rgb(encode_neg_pixel(base_lin, [0.15, 0.85, 0.15], d_max), &analysis);
        let blue_out = invert_rgb(encode_neg_pixel(base_lin, [0.15, 0.15, 0.85], d_max), &analysis);
        assert!(red_out[0] > red_out[1] + 0.3 && red_out[0] > red_out[2] + 0.3);
        assert!(green_out[1] > green_out[0] + 0.3 && green_out[1] > green_out[2] + 0.3);
        assert!(blue_out[2] > blue_out[0] + 0.3 && blue_out[2] > blue_out[1] + 0.3);

        let _ = std::fs::remove_file(&tmp);
    }

    #[test]
    fn sample_base_respects_all_four_display_rotations() {
        let mut img = RgbImage::from_pixel(100, 100, Rgb([128, 128, 128]));
        // Top-left quadrant (0..50, 0..50) is distinct warm orange
        for y in 0..50u32 {
            for x in 0..50u32 {
                img.put_pixel(x, y, Rgb([210, 130, 80]));
            }
        }
        let tmp = std::env::temp_dir().join("flimini_test_rot_sample.png");
        img.save(&tmp).unwrap();

        // Display coordinates where the raw top-left quadrant appears for each rotation:
        let cases = [
            (0, 0.25, 0.25),
            (90, 0.75, 0.25),
            (180, 0.75, 0.75),
            (270, 0.25, 0.75),
        ];
        for (rot, nx, ny) in cases {
            let s = sample_base_at_normalized(&tmp, nx, ny, rot).unwrap();
            assert!((s[0] - 210.0 / 255.0).abs() < 0.02, "rot {rot} R={}", s[0]);
            assert!((s[1] - 130.0 / 255.0).abs() < 0.02, "rot {rot} G={}", s[1]);
            assert!((s[2] - 80.0 / 255.0).abs() < 0.02, "rot {rot} B={}", s[2]);
        }

        let _ = std::fs::remove_file(&tmp);
    }
}
