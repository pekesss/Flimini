use crate::watermark::{
    apply_frame_and_watermark, blend_rgb, draw_dashed_hline, draw_dx_barcode_strip,
    draw_mono_text, draw_sans_bold_text, draw_styled_text, fill_rect, fill_rounded_rect_aa,
    format_rebate_frame_labels, measure_mono_text, measure_styled_text, parse_hex_rgb,
    FilmRebatePayload, WatermarkConfig,
};
use chrono::Local;
use fast_image_resize::images::Image;
use fast_image_resize::{FilterType, PixelType, ResizeAlg, ResizeOptions, Resizer};
use image::codecs::jpeg::JpegEncoder;
use image::codecs::png::PngEncoder;
use image::{DynamicImage, ImageDecoder, ImageEncoder, ImageReader, Rgb, RgbImage};
use little_exif::exif_tag::ExifTag;
use little_exif::metadata::Metadata;
use rayon::prelude::*;
use serde::{Deserialize, Serialize};
use std::fs::{self, File};
use std::io::BufWriter;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct PhotoEditParams {
    #[serde(default)]
    straighten: f64,
    #[serde(default)]
    flip_h: bool,
    #[serde(default)]
    flip_v: bool,
    #[serde(default)]
    crop_x: f64,
    #[serde(default)]
    crop_y: f64,
    #[serde(default = "default_one")]
    crop_w: f64,
    #[serde(default = "default_one")]
    crop_h: f64,
    #[serde(default)]
    temperature: f64,
    #[serde(default)]
    tint: f64,
    #[serde(default)]
    exposure: f64,
    #[serde(default)]
    highlights: f64,
    #[serde(default)]
    shadows: f64,
    #[serde(default)]
    contrast: f64,
    #[serde(default)]
    vibrance: f64,
    #[serde(default)]
    invert: bool,
    #[serde(default)]
    neg_enabled: bool,
    #[serde(default = "default_neg_mode")]
    neg_mode: String,
    #[serde(default = "default_neg_base_rgb")]
    neg_base_rgb: [f64; 3],
    #[serde(default = "default_neg_d_low")]
    neg_d_low: [f64; 3],
    #[serde(default = "default_neg_d_high")]
    neg_d_high: [f64; 3],
    #[serde(default = "default_neg_gamma")]
    neg_gamma: f64,
    #[serde(default)]
    neg_black: f64,
    #[serde(default = "default_neg_roll")]
    neg_roll: f64,
    #[serde(default = "default_identity_curve")]
    curve_rgb: Vec<[f64; 2]>,
    #[serde(default = "default_identity_curve")]
    curve_r: Vec<[f64; 2]>,
    #[serde(default = "default_identity_curve")]
    curve_g: Vec<[f64; 2]>,
    #[serde(default = "default_identity_curve")]
    curve_b: Vec<[f64; 2]>,
}

fn default_identity_curve() -> Vec<[f64; 2]> {
    vec![[0.0, 0.0], [1.0, 1.0]]
}

fn normalize_curve_points(pts: &[[f64; 2]]) -> Vec<[f64; 2]> {
    let mut cleaned: Vec<[f64; 2]> = pts
        .iter()
        .map(|p| [p[0].clamp(0.0, 1.0), p[1].clamp(0.0, 1.0)])
        .collect();
    cleaned.sort_by(|a, b| a[0].partial_cmp(&b[0]).unwrap_or(std::cmp::Ordering::Equal));
    let mut deduped: Vec<[f64; 2]> = Vec::with_capacity(cleaned.len());
    for p in cleaned {
        if let Some(last) = deduped.last_mut() {
            if (p[0] - last[0]).abs() < 1e-4 {
                last[1] = p[1];
                continue;
            }
        }
        deduped.push(p);
    }
    if deduped.len() < 2 {
        return default_identity_curve();
    }
    deduped
}

fn is_curve_modified(pts: &[[f64; 2]]) -> bool {
    if pts.len() < 2 {
        return false;
    }
    if pts.len() == 2 {
        return (pts[0][0] - 0.0).abs() > 0.002
            || (pts[0][1] - 0.0).abs() > 0.002
            || (pts[1][0] - 1.0).abs() > 0.002
            || (pts[1][1] - 1.0).abs() > 0.002;
    }
    true
}

/// Fritsch–Carlson monotone cubic Hermite spline evaluation (no overshoot/reversal).
fn eval_monotone_curve(x_in: f64, raw_pts: &[[f64; 2]]) -> f64 {
    let pts = normalize_curve_points(raw_pts);
    let n = pts.len();
    let x = x_in.clamp(0.0, 1.0);
    if x <= pts[0][0] {
        return pts[0][1];
    }
    if x >= pts[n - 1][0] {
        return pts[n - 1][1];
    }
    if n == 2 {
        let dx = (pts[1][0] - pts[0][0]).max(1e-6);
        let t = (x - pts[0][0]) / dx;
        return (pts[0][1] + t * (pts[1][1] - pts[0][1])).clamp(0.0, 1.0);
    }

    let mut dxs = vec![0.0; n - 1];
    let mut slopes = vec![0.0; n - 1];
    for i in 0..(n - 1) {
        let dx = (pts[i + 1][0] - pts[i][0]).max(1e-6);
        dxs[i] = dx;
        slopes[i] = (pts[i + 1][1] - pts[i][1]) / dx;
    }

    let mut m = vec![0.0; n];
    m[0] = slopes[0];
    m[n - 1] = slopes[n - 2];
    for i in 1..(n - 1) {
        if slopes[i - 1] * slopes[i] <= 0.0 {
            m[i] = 0.0;
        } else {
            m[i] = (slopes[i - 1] + slopes[i]) * 0.5;
        }
    }

    for i in 0..(n - 1) {
        if slopes[i].abs() < 1e-8 {
            m[i] = 0.0;
            m[i + 1] = 0.0;
        } else {
            let a = m[i] / slopes[i];
            let b = m[i + 1] / slopes[i];
            let sum_sq = a * a + b * b;
            if sum_sq > 9.0 {
                let tau = 3.0 / sum_sq.sqrt();
                m[i] = tau * a * slopes[i];
                m[i + 1] = tau * b * slopes[i];
            }
        }
    }

    let mut seg = 0usize;
    for i in 0..(n - 1) {
        if x >= pts[i][0] && x <= pts[i + 1][0] {
            seg = i;
            break;
        }
    }
    let h = dxs[seg];
    let t = (x - pts[seg][0]) / h;
    let t2 = t * t;
    let t3 = t2 * t;
    let h00 = 2.0 * t3 - 3.0 * t2 + 1.0;
    let h10 = t3 - 2.0 * t2 + t;
    let h01 = -2.0 * t3 + 3.0 * t2;
    let h11 = t3 - t2;

    (h00 * pts[seg][1] + h10 * h * m[seg] + h01 * pts[seg + 1][1] + h11 * h * m[seg + 1])
        .clamp(0.0, 1.0)
}

fn default_neg_mode() -> String {
    "color".to_string()
}

fn default_neg_base_rgb() -> [f64; 3] {
    [0.85, 0.55, 0.35]
}

fn default_neg_d_low() -> [f64; 3] {
    [0.02, 0.02, 0.02]
}

fn default_neg_d_high() -> [f64; 3] {
    [1.15, 1.15, 1.15]
}

fn default_neg_gamma() -> f64 {
    1.05
}

fn default_neg_roll() -> f64 {
    30.0
}

fn default_one() -> f64 {
    1.0
}

#[derive(Clone)]
pub struct ExportPhotoJob {
    pub file_path: String,
    pub file_name: String,
    pub frame_index: i64,
    pub rotation: i64,
    pub edit_json: String,
}

#[derive(Clone)]
pub struct ExportRollMeta {
    pub title: String,
    pub film_stock: String,
    pub camera: String,
    pub lens: String,
    pub lab_name: String,
}

#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BorderConfig {
    #[serde(default)]
    pub enabled: bool,
    #[serde(default = "default_border_style")]
    pub style: String,
    #[serde(default = "default_border_color")]
    pub color: String,
    #[serde(default = "default_border_padding")]
    pub padding_pct: f64,
}

fn default_border_style() -> String {
    "uniform".to_string()
}

fn default_border_color() -> String {
    "#FFFFFF".to_string()
}

fn default_border_padding() -> f64 {
    7.0
}

impl Default for BorderConfig {
    fn default() -> Self {
        Self {
            enabled: false,
            style: default_border_style(),
            color: default_border_color(),
            padding_pct: default_border_padding(),
        }
    }
}

#[derive(Clone)]
pub struct ExportOptions {
    pub output_dir: PathBuf,
    pub format: String,
    pub quality: u8,
    pub max_long_edge: u32,
    pub naming_rule: String,
    pub write_exif: bool,
    pub border: BorderConfig,
    pub watermark: WatermarkConfig,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportProgressEvent {
    pub done: usize,
    pub total: usize,
    pub current_file: String,
    pub finished: bool,
    pub output_dir: String,
    pub error: Option<String>,
}

pub fn sanitize_stem(raw: &str) -> String {
    let cleaned: String = raw
        .trim()
        .chars()
        .map(|c| {
            if matches!(c, '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*' | ' ') {
                '_'
            } else {
                c
            }
        })
        .collect();
    let trimmed = cleaned.trim_matches(|c| c == '_' || c == '.');
    if trimmed.is_empty() {
        "Flimini".to_string()
    } else {
        trimmed.to_string()
    }
}

fn compute_straighten_scale(deg: f64, aspect: f64) -> f64 {
    let rad = deg.abs().to_radians();
    if rad < 1e-4 {
        return 1.0;
    }
    let sin = rad.sin();
    let cos = rad.cos();
    let safe_aspect = aspect.clamp(0.25, 4.0);
    (cos + sin / safe_aspect).max(cos + sin * safe_aspect)
}

fn straighten_bilinear(src: &RgbImage, deg: f64) -> RgbImage {
    if deg.abs() < 0.01 {
        return src.clone();
    }
    let (w, h) = src.dimensions();
    let aspect = w as f64 / h.max(1) as f64;
    let scale = compute_straighten_scale(deg, aspect);
    let rad = (-deg).to_radians();
    let cos = rad.cos();
    let sin = rad.sin();
    let cx = (w as f64 - 1.0) / 2.0;
    let cy = (h as f64 - 1.0) / 2.0;

    let mut dst = RgbImage::new(w, h);
    for y in 0..h {
        let dy = (y as f64 - cy) / scale;
        for x in 0..w {
            let dx = (x as f64 - cx) / scale;
            let sx = dx * cos - dy * sin + cx;
            let sy = dx * sin + dy * cos + cy;

            let sx_clamped = sx.clamp(0.0, (w - 1) as f64);
            let sy_clamped = sy.clamp(0.0, (h - 1) as f64);
            let x0 = sx_clamped.floor() as u32;
            let y0 = sy_clamped.floor() as u32;
            let x1 = (x0 + 1).min(w - 1);
            let y1 = (y0 + 1).min(h - 1);
            let fx = sx_clamped - x0 as f64;
            let fy = sy_clamped - y0 as f64;

            let p00 = src.get_pixel(x0, y0).0;
            let p10 = src.get_pixel(x1, y0).0;
            let p01 = src.get_pixel(x0, y1).0;
            let p11 = src.get_pixel(x1, y1).0;

            let mut out = [0u8; 3];
            for c in 0..3 {
                let top = p00[c] as f64 * (1.0 - fx) + p10[c] as f64 * fx;
                let bot = p01[c] as f64 * (1.0 - fx) + p11[c] as f64 * fx;
                out[c] = (top * (1.0 - fy) + bot * fy).round().clamp(0.0, 255.0) as u8;
            }
            dst.put_pixel(x, y, Rgb(out));
        }
    }
    dst
}

fn resize_lanczos_if_needed(rgb: RgbImage, max_long_edge: u32) -> Result<RgbImage, String> {
    if max_long_edge == 0 {
        return Ok(rgb);
    }
    let (src_w, src_h) = rgb.dimensions();
    let long_edge = src_w.max(src_h);
    if long_edge <= max_long_edge {
        return Ok(rgb);
    }
    let scale = max_long_edge as f64 / long_edge as f64;
    let dst_w = ((src_w as f64 * scale).round() as u32).max(1);
    let dst_h = ((src_h as f64 * scale).round() as u32).max(1);

    let src_image = Image::from_vec_u8(src_w, src_h, rgb.into_raw(), PixelType::U8x3)
        .map_err(|e| format!("构建缩放源图失败: {e}"))?;
    let mut dst_image = Image::new(dst_w, dst_h, PixelType::U8x3);
    let mut resizer = Resizer::new();
    let options = ResizeOptions::new().resize_alg(ResizeAlg::Convolution(FilterType::Lanczos3));
    resizer
        .resize(&src_image, &mut dst_image, &options)
        .map_err(|e| format!("高清缩放失败: {e}"))?;
    RgbImage::from_raw(dst_w, dst_h, dst_image.into_vec())
        .ok_or_else(|| "重建缩放缓冲失败".to_string())
}

fn eval_tone_curve(x: f64, exposure: f64, highlights: f64, shadows: f64, contrast: f64) -> f64 {
    let mut v = x * 2.0_f64.powf(exposure.clamp(-2.0, 2.0));
    v = v.clamp(0.0, 1.0);

    // Endpoint-anchored bell curves: pure black (0) and pure white (1) never lift or crush
    if shadows.abs() > 0.01 {
        let shadow_mask = v * (1.0 - v).powf(2.4);
        v += (shadows / 100.0) * 1.9 * shadow_mask;
    }
    if highlights.abs() > 0.01 {
        let high_mask = (1.0 - v) * v.powf(2.4);
        v += (highlights / 100.0) * 1.9 * high_mask;
    }
    v = v.clamp(0.0, 1.0);

    if contrast.abs() > 0.01 {
        let c = 1.0 + (contrast / 100.0) * 0.65;
        v = ((v - 0.5) * c + 0.5).clamp(0.0, 1.0);
    }
    v
}

/// Perceptual vibrance: boosts lower-saturation pixels more strongly while
/// dampening adjustments on already-saturated colors and skin-tone hues.
fn apply_vibrance(r: f64, g: f64, b: f64, vib: f64, is_bw: bool) -> (f64, f64, f64) {
    let lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    if is_bw {
        return (lum, lum, lum);
    }
    let v = (vib / 100.0).clamp(-1.0, 1.0);
    if v.abs() <= 0.005 {
        return (r, g, b);
    }
    let eff_sat = if v > 0.0 {
        let max_c = r.max(g).max(b);
        let min_c = r.min(g).min(b);
        let sat_cur = (max_c - min_c) / max_c.max(0.001);
        let rg = ((r - g) * 4.0).clamp(0.0, 1.0);
        let gb = ((g - b) * 4.0).clamp(0.0, 1.0);
        let skin = rg * gb * (1.0 - (((r - g) - (g - b) * 1.4).abs() * 3.0).clamp(0.0, 1.0));
        let skin_protect = 1.0 - 0.55 * skin;
        1.0 + v * 0.95 * (1.0 - sat_cur * 0.78) * skin_protect
    } else {
        (1.0 + v * 0.85).clamp(0.0, 1.0)
    };
    (
        (lum + (r - lum) * eff_sat).clamp(0.0, 1.0),
        (lum + (g - lum) * eff_sat).clamp(0.0, 1.0),
        (lum + (b - lum) * eff_sat).clamp(0.0, 1.0),
    )
}

fn apply_color_grade(rgb: &mut RgbImage, edit: &PhotoEditParams) {
    let has_neg = edit.neg_enabled;
    let is_neg_bw = has_neg && edit.neg_mode.eq_ignore_ascii_case("bw");
    let has_curve = is_curve_modified(&edit.curve_rgb)
        || is_curve_modified(&edit.curve_r)
        || is_curve_modified(&edit.curve_g)
        || is_curve_modified(&edit.curve_b);
    let has_tone = edit.invert
        || has_neg
        || has_curve
        || edit.exposure.abs() > 0.005
        || edit.highlights.abs() > 0.01
        || edit.shadows.abs() > 0.01
        || edit.contrast.abs() > 0.01;
    let has_color = is_neg_bw
        || edit.temperature.abs() > 0.01
        || edit.tint.abs() > 0.01
        || edit.vibrance.abs() > 0.01;
    if !has_tone && !has_color {
        return;
    }

    let mut lut_r = [0.0f64; 256];
    let mut lut_g = [0.0f64; 256];
    let mut lut_b = [0.0f64; 256];
    for i in 0..256 {
        let raw = i as f64 / 255.0;
        let (xr, xg, xb) = if has_neg {
            (
                crate::negative::eval_negative_channel(
                    raw,
                    edit.neg_base_rgb[0],
                    edit.neg_d_low[0],
                    edit.neg_d_high[0],
                    edit.neg_gamma,
                    edit.neg_black,
                    edit.neg_roll,
                ),
                crate::negative::eval_negative_channel(
                    raw,
                    edit.neg_base_rgb[1],
                    edit.neg_d_low[1],
                    edit.neg_d_high[1],
                    edit.neg_gamma,
                    edit.neg_black,
                    edit.neg_roll,
                ),
                crate::negative::eval_negative_channel(
                    raw,
                    edit.neg_base_rgb[2],
                    edit.neg_d_low[2],
                    edit.neg_d_high[2],
                    edit.neg_gamma,
                    edit.neg_black,
                    edit.neg_roll,
                ),
            )
        } else if edit.invert {
            (1.0 - raw, 1.0 - raw, 1.0 - raw)
        } else {
            (raw, raw, raw)
        };

        let mut tr = if has_tone {
            eval_tone_curve(xr, edit.exposure, edit.highlights, edit.shadows, edit.contrast)
        } else {
            xr
        };
        let mut tg = if has_tone {
            eval_tone_curve(xg, edit.exposure, edit.highlights, edit.shadows, edit.contrast)
        } else {
            xg
        };
        let mut tb = if has_tone {
            eval_tone_curve(xb, edit.exposure, edit.highlights, edit.shadows, edit.contrast)
        } else {
            xb
        };
        if has_curve {
            tr = eval_monotone_curve(tr, &edit.curve_rgb);
            tg = eval_monotone_curve(tg, &edit.curve_rgb);
            tb = eval_monotone_curve(tb, &edit.curve_rgb);
            tr = eval_monotone_curve(tr, &edit.curve_r);
            tg = eval_monotone_curve(tg, &edit.curve_g);
            tb = eval_monotone_curve(tb, &edit.curve_b);
        }
        lut_r[i] = tr;
        lut_g[i] = tg;
        lut_b[i] = tb;
    }

    let temp = edit.temperature / 100.0;
    let tint = edit.tint / 100.0;
    let r_gain = (1.0 + temp * 0.18 + tint * 0.08).clamp(0.5, 1.6);
    let g_gain = (1.0 - tint * 0.14).clamp(0.5, 1.6);
    let b_gain = (1.0 - temp * 0.18 + tint * 0.08).clamp(0.5, 1.6);

    for pixel in rgb.pixels_mut() {
        let mut r = lut_r[pixel.0[0] as usize];
        let mut g = lut_g[pixel.0[1] as usize];
        let mut b = lut_b[pixel.0[2] as usize];

        if has_color {
            r = (r * r_gain).clamp(0.0, 1.0);
            g = (g * g_gain).clamp(0.0, 1.0);
            b = (b * b_gain).clamp(0.0, 1.0);

            (r, g, b) = apply_vibrance(r, g, b, edit.vibrance, is_neg_bw);
        }

        pixel.0[0] = (r * 255.0).round().clamp(0.0, 255.0) as u8;
        pixel.0[1] = (g * 255.0).round().clamp(0.0, 255.0) as u8;
        pixel.0[2] = (b * 255.0).round().clamp(0.0, 255.0) as u8;
    }
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ColorGradePatch {
    pub temperature: f64,
    pub tint: f64,
    pub exposure: f64,
    pub highlights: f64,
    pub shadows: f64,
    pub contrast: f64,
    pub vibrance: f64,
    #[serde(default)]
    pub invert: bool,
    #[serde(default)]
    pub neg_enabled: bool,
    #[serde(default = "default_neg_mode")]
    pub neg_mode: String,
    #[serde(default = "default_neg_base_rgb")]
    pub neg_base_rgb: [f64; 3],
    #[serde(default = "default_neg_d_low")]
    pub neg_d_low: [f64; 3],
    #[serde(default = "default_neg_d_high")]
    pub neg_d_high: [f64; 3],
    #[serde(default = "default_neg_gamma")]
    pub neg_gamma: f64,
    #[serde(default)]
    pub neg_black: f64,
    #[serde(default = "default_neg_roll")]
    pub neg_roll: f64,
    #[serde(default = "default_identity_curve")]
    pub curve_rgb: Vec<[f64; 2]>,
    #[serde(default = "default_identity_curve")]
    pub curve_r: Vec<[f64; 2]>,
    #[serde(default = "default_identity_curve")]
    pub curve_g: Vec<[f64; 2]>,
    #[serde(default = "default_identity_curve")]
    pub curve_b: Vec<[f64; 2]>,
}

#[derive(Clone, Serialize, Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct AutoEnhanceResult {
    pub temperature: f64,
    pub tint: f64,
    pub exposure: f64,
    pub highlights: f64,
    pub shadows: f64,
    pub contrast: f64,
    pub vibrance: f64,
    pub scene_label: String,
}

pub(crate) fn analyze_auto_enhance_rgb(
    rgb: &RgbImage,
    is_bw_override: bool,
) -> Result<AutoEnhanceResult, String> {
    let (w, h) = rgb.dimensions();
    if w < 4 || h < 4 {
        return Err("图像尺寸过小".to_string());
    }

    let x_start = w / 20;
    let x_end = (w - x_start).max(x_start + 1);
    let y_start = h / 20;
    let y_end = (h - y_start).max(y_start + 1);

    let mut lums: Vec<f64> = Vec::with_capacity(((x_end - x_start) * (y_end - y_start)) as usize);
    let mut r_sum = 0.0f64;
    let mut g_sum = 0.0f64;
    let mut b_sum = 0.0f64;
    let mut chroma_sum = 0.0f64;
    let mut neutral_count = 0.0f64;
    let mut dark_pixels = 0usize;
    let mut bright_pixels = 0usize;
    let mut clipped_hi_pixels = 0usize;

    for y in y_start..y_end {
        for x in x_start..x_end {
            let p = rgb.get_pixel(x, y).0;
            let r = p[0] as f64 / 255.0;
            let g = p[1] as f64 / 255.0;
            let b = p[2] as f64 / 255.0;
            let lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
            lums.push(lum);
            if lum < 0.12 {
                dark_pixels += 1;
            }
            if lum > 0.80 {
                bright_pixels += 1;
            }
            if lum > 0.96 {
                clipped_hi_pixels += 1;
            }
            let max_c = r.max(g).max(b);
            let min_c = r.min(g).min(b);
            let chroma = max_c - min_c;
            chroma_sum += chroma;
            if lum > 0.12 && lum < 0.88 && chroma < 0.16 {
                r_sum += r;
                g_sum += g;
                b_sum += b;
                neutral_count += 1.0;
            }
        }
    }

    if lums.is_empty() {
        return Err("无有效像素".to_string());
    }
    lums.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
    let n = lums.len();
    let nf = n as f64;
    let p05 = lums[(nf * 0.05) as usize];
    let p15 = lums[(nf * 0.15) as usize];
    let p50 = lums[n / 2];
    let p95 = lums[((nf * 0.95) as usize).min(n - 1)];
    let p98 = lums[((nf * 0.98) as usize).min(n - 1)];
    let span = p95 - p05;

    let dark_frac = dark_pixels as f64 / nf;
    let bright_frac = bright_pixels as f64 / nf;
    let clipped_hi_frac = clipped_hi_pixels as f64 / nf;
    let mean_chroma = chroma_sum / nf;
    let neutral_frac = neutral_count / nf;
    let is_mono = is_bw_override || mean_chroma < 0.032;

    let (temp_raw, tint_raw) = if !is_mono && neutral_frac >= 0.12 && neutral_count >= 20.0 {
        let r_avg = r_sum / neutral_count;
        let g_avg = g_sum / neutral_count;
        let b_avg = b_sum / neutral_count;
        let gray = ((r_avg + g_avg + b_avg) / 3.0).max(0.10);
        let t_raw = ((b_avg - r_avg) / gray) * 60.0;
        let tn_raw = ((g_avg - (r_avg + b_avg) * 0.5) / gray) * 70.0;
        (
            if t_raw.abs() < 4.0 { 0.0 } else { t_raw },
            if tn_raw.abs() < 4.0 { 0.0 } else { tn_raw },
        )
    } else {
        (0.0, 0.0)
    };

    let (exposure, highlights, shadows, contrast, vibrance, temperature, tint, scene_label) =
        if (p50 < 0.22 && dark_frac > 0.42 && p98 > 0.55) || (p50 < 0.16 && p95 > 0.40) {
            // Low-key / night sky / silhouette: preserve deep blacks, only tame harsh highlights
            let hi = if p98 > 0.93 {
                -((p98 - 0.91) * 260.0).clamp(6.0, 26.0).round()
            } else {
                0.0
            };
            let con = if p05 > 0.06 { 4.0 } else { 0.0 };
            let vib = if !is_mono && mean_chroma < 0.14 { 4.0 } else { 0.0 };
            (
                0.0,
                hi,
                0.0,
                con,
                vib,
                temp_raw.clamp(-10.0, 10.0).round(),
                tint_raw.clamp(-10.0, 10.0).round(),
                "夜景低调",
            )
        } else if p50 > 0.68 && bright_frac > 0.38 && clipped_hi_frac < 0.18 {
            // High-key / snow / airy bright scene: keep clean whites, never pull to muddy gray
            let hi = if p98 > 0.95 {
                -((p98 - 0.93) * 220.0).clamp(5.0, 20.0).round()
            } else {
                0.0
            };
            let sh = if p05 > 0.42 { -6.0 } else { 0.0 };
            let con = if span < 0.45 { 8.0 } else { 0.0 };
            let vib = if !is_mono && mean_chroma < 0.14 { 6.0 } else { 0.0 };
            (
                0.0,
                hi,
                sh,
                con,
                vib,
                temp_raw.clamp(-10.0, 10.0).round(),
                tint_raw.clamp(-10.0, 10.0).round(),
                "雪景高调",
            )
        } else if (0.28..=0.62).contains(&p50)
            && p05 <= 0.14
            && p95 >= 0.76
            && p98 <= 0.94
            && span >= 0.62
        {
            // Well-balanced photo: restraint dead-zone, avoid over-processing
            let vib = if !is_mono && mean_chroma < 0.11 { 4.0 } else { 0.0 };
            let temp = if temp_raw.abs() > 7.0 {
                temp_raw.clamp(-14.0, 14.0).round()
            } else {
                0.0
            };
            let tint = if tint_raw.abs() > 6.0 {
                tint_raw.clamp(-14.0, 14.0).round()
            } else {
                0.0
            };
            (0.0, 0.0, 0.0, 0.0, vib, temp, tint, "均衡原片")
        } else {
            // Standard corrective pipeline
            let mut ev = if p50 < 0.32 && p50 > 0.02 {
                let raw_ev = (0.42 / p50).log2() * 0.38;
                raw_ev.clamp(0.0, 0.65)
            } else if p50 > 0.64 {
                let raw_ev = (0.54 / p50).log2() * 0.38;
                raw_ev.clamp(-0.65, 0.0)
            } else {
                0.0
            };
            if ev > 0.0 && p98 > 0.85 {
                let max_ev = (0.96 / p98).log2().max(0.0);
                ev = ev.min(max_ev);
            }
            ev = (ev * 20.0).round() / 20.0;

            let hi = if p98 > 0.92 {
                -((p98 - 0.90) * 280.0).clamp(8.0, 36.0).round()
            } else if p95 < 0.72 {
                ((0.76 - p95) * 90.0).clamp(4.0, 18.0).round()
            } else {
                0.0
            };

            let sh = if p15 < 0.12 && p50 < 0.45 && dark_frac < 0.42 {
                ((0.14 - p15) * 180.0).clamp(6.0, 28.0).round()
            } else if p05 > 0.16 {
                -((p05 - 0.13) * 140.0).clamp(6.0, 22.0).round()
            } else {
                0.0
            };

            let con = if span < 0.58 {
                ((0.64 - span) * 60.0).clamp(6.0, 22.0).round()
            } else if span > 0.88 && p98 > 0.94 && p05 < 0.04 {
                -8.0
            } else {
                0.0
            };

            let vib = if is_mono {
                0.0
            } else if mean_chroma < 0.12 {
                12.0
            } else if mean_chroma < 0.18 {
                6.0
            } else {
                0.0
            };

            let label = if span < 0.58 && p05 > 0.14 {
                "偏灰低反差"
            } else if ev > 0.05 {
                "欠曝暗调"
            } else if p98 > 0.94 || ev < -0.05 {
                "过曝高反差"
            } else {
                "标准场景"
            };

            (
                ev,
                hi,
                sh,
                con,
                vib,
                temp_raw.clamp(-18.0, 18.0).round(),
                tint_raw.clamp(-18.0, 18.0).round(),
                label,
            )
        };

    Ok(AutoEnhanceResult {
        temperature,
        tint,
        exposure,
        highlights,
        shadows,
        contrast,
        vibrance,
        scene_label: scene_label.to_string(),
    })
}

pub fn analyze_auto_enhance(
    image_path: &Path,
    existing_edit_json: Option<&str>,
) -> Result<AutoEnhanceResult, String> {
    let img = ImageReader::open(image_path)
        .map_err(|e| format!("读取图像失败: {e}"))?
        .with_guessed_format()
        .map_err(|e| format!("识别格式失败: {e}"))?
        .decode()
        .map_err(|e| format!("解码失败: {e}"))?;
    let mut rgb = img.to_rgb8();

    let edit: PhotoEditParams = existing_edit_json
        .and_then(|s| serde_json::from_str(s).ok())
        .unwrap_or_default();

    let is_bw_override = edit.neg_enabled && edit.neg_mode.eq_ignore_ascii_case("bw");

    // Pre-apply ONLY negative/invert stage so auto-enhance analyzes the positive image
    if edit.neg_enabled || edit.invert {
        let mut lut_r = [0u8; 256];
        let mut lut_g = [0u8; 256];
        let mut lut_b = [0u8; 256];
        for i in 0..256 {
            let raw = i as f64 / 255.0;
            let (xr, xg, xb) = if edit.neg_enabled {
                (
                    crate::negative::eval_negative_channel(
                        raw,
                        edit.neg_base_rgb[0],
                        edit.neg_d_low[0],
                        edit.neg_d_high[0],
                        edit.neg_gamma,
                        edit.neg_black,
                        edit.neg_roll,
                    ),
                    crate::negative::eval_negative_channel(
                        raw,
                        edit.neg_base_rgb[1],
                        edit.neg_d_low[1],
                        edit.neg_d_high[1],
                        edit.neg_gamma,
                        edit.neg_black,
                        edit.neg_roll,
                    ),
                    crate::negative::eval_negative_channel(
                        raw,
                        edit.neg_base_rgb[2],
                        edit.neg_d_low[2],
                        edit.neg_d_high[2],
                        edit.neg_gamma,
                        edit.neg_black,
                        edit.neg_roll,
                    ),
                )
            } else {
                (1.0 - raw, 1.0 - raw, 1.0 - raw)
            };
            lut_r[i] = (xr * 255.0).round().clamp(0.0, 255.0) as u8;
            lut_g[i] = (xg * 255.0).round().clamp(0.0, 255.0) as u8;
            lut_b[i] = (xb * 255.0).round().clamp(0.0, 255.0) as u8;
        }
        for pixel in rgb.pixels_mut() {
            pixel.0[0] = lut_r[pixel.0[0] as usize];
            pixel.0[1] = lut_g[pixel.0[1] as usize];
            pixel.0[2] = lut_b[pixel.0[2] as usize];
        }
    }

    analyze_auto_enhance_rgb(&rgb, is_bw_override)
}

fn write_film_exif(dst_path: &Path, meta: &ExportRollMeta) {
    let mut exif = Metadata::new();
    exif.set_tag(ExifTag::Software("Flimini".to_string()));
    if !meta.camera.trim().is_empty() {
        exif.set_tag(ExifTag::Model(meta.camera.trim().to_string()));
    }
    if !meta.lens.trim().is_empty() {
        exif.set_tag(ExifTag::LensModel(meta.lens.trim().to_string()));
    }
    let mut desc_parts = Vec::new();
    if !meta.film_stock.trim().is_empty() {
        desc_parts.push(format!("Film: {}", meta.film_stock.trim()));
    }
    if !meta.title.trim().is_empty() {
        desc_parts.push(format!("Roll: {}", meta.title.trim()));
    }
    if !meta.lab_name.trim().is_empty() {
        desc_parts.push(format!("Lab: {}", meta.lab_name.trim()));
    }
    if !desc_parts.is_empty() {
        exif.set_tag(ExifTag::ImageDescription(desc_parts.join(" | ")));
    }
    let _ = exif.write_to_file(dst_path);
}

fn paths_refer_to_same_file(a: &Path, b: &Path) -> bool {
    if let (Ok(ca), Ok(cb)) = (fs::canonicalize(a), fs::canonicalize(b)) {
        return ca.to_string_lossy().eq_ignore_ascii_case(&cb.to_string_lossy());
    }
    a.to_string_lossy().eq_ignore_ascii_case(&b.to_string_lossy())
}

fn plan_unique_export_names(
    jobs: &[ExportPhotoJob],
    meta: &ExportRollMeta,
    opts: &ExportOptions,
) -> Vec<String> {
    let ext = if opts.format.eq_ignore_ascii_case("png") {
        "png"
    } else {
        "jpg"
    };
    let prefix = Local::now().format("%Y-%m").to_string();
    let label = if !meta.film_stock.trim().is_empty() {
        sanitize_stem(&meta.film_stock)
    } else {
        sanitize_stem(&meta.title)
    };

    let mut used_lower = std::collections::HashSet::<String>::new();
    let mut out = Vec::with_capacity(jobs.len());

    for (idx, job) in jobs.iter().enumerate() {
        let seq_num = idx + 1;
        let base_stem = if opts.naming_rule == "original" {
            Path::new(&job.file_name)
                .file_stem()
                .and_then(|s| s.to_str())
                .map(sanitize_stem)
                .unwrap_or_else(|| format!("frame_{:03}", job.frame_index))
        } else {
            format!("{prefix}_{label}_{seq_num:03}")
        };

        let src_path = Path::new(&job.file_path);
        let mut candidate_stem = base_stem.clone();
        let mut candidate_name = format!("{candidate_stem}.{ext}");

        // Guard against overwriting original read-only scan file in-place
        if paths_refer_to_same_file(&opts.output_dir.join(&candidate_name), src_path) {
            candidate_stem = format!("{base_stem}_flimini");
            candidate_name = format!("{candidate_stem}.{ext}");
        }

        // Guard against parallel duplicate-filename collisions in the same batch
        let mut suffix = 2u32;
        while used_lower.contains(&candidate_name.to_ascii_lowercase())
            || paths_refer_to_same_file(&opts.output_dir.join(&candidate_name), src_path)
        {
            candidate_name = format!("{candidate_stem}_{suffix}.{ext}");
            suffix += 1;
        }

        used_lower.insert(candidate_name.to_ascii_lowercase());
        out.push(candidate_name);
    }

    out
}

fn open_large_image_reader(
    path: &Path,
) -> Result<ImageReader<std::io::BufReader<File>>, String> {
    let mut reader = ImageReader::open(path)
        .map_err(|e| format!("打开原片失败: {e}"))?
        .with_guessed_format()
        .map_err(|e| format!("识别格式失败: {e}"))?;
    let mut limits = image::Limits::default();
    limits.max_alloc = Some(2 * 1024 * 1024 * 1024);
    reader.limits(limits);
    Ok(reader)
}

fn export_single_photo(
    job: &ExportPhotoJob,
    meta: &ExportRollMeta,
    opts: &ExportOptions,
    planned_out_name: &str,
) -> Result<String, String> {
    let src_path = Path::new(&job.file_path);
    let mut decoder = open_large_image_reader(src_path)
        .map_err(|e| format!("{} ({})", e, job.file_name))?
        .into_decoder()
        .map_err(|e| format!("初始化解码器 {} 失败: {e}", job.file_name))?;
    let icc_profile = decoder.icc_profile().ok().flatten();
    let img: DynamicImage = DynamicImage::from_decoder(decoder)
        .map_err(|e| format!("解码 {} 失败: {e}", job.file_name))?;

    let edit: PhotoEditParams =
        serde_json::from_str(&job.edit_json).unwrap_or_default();

    let rotated = match ((job.rotation % 360) + 360) % 360 {
        90 => img.rotate90(),
        180 => img.rotate180(),
        270 => img.rotate270(),
        _ => img,
    };

    let flipped_h = if edit.flip_h {
        rotated.fliph()
    } else {
        rotated
    };
    let flipped = if edit.flip_v {
        flipped_h.flipv()
    } else {
        flipped_h
    };

    let mut rgb = flipped.to_rgb8();
    if edit.straighten.abs() >= 0.01 {
        rgb = straighten_bilinear(&rgb, edit.straighten);
    }

    let (w, h) = rgb.dimensions();
    let cx = (edit.crop_x.clamp(0.0, 0.95) * w as f64).round() as u32;
    let cy = (edit.crop_y.clamp(0.0, 0.95) * h as f64).round() as u32;
    let cw = ((edit.crop_w.clamp(0.05, 1.0) * w as f64).round() as u32)
        .max(1)
        .min(w.saturating_sub(cx).max(1));
    let ch = ((edit.crop_h.clamp(0.05, 1.0) * h as f64).round() as u32)
        .max(1)
        .min(h.saturating_sub(cy).max(1));

    let cropped = if cx > 0 || cy > 0 || cw < w || ch < h {
        DynamicImage::ImageRgb8(rgb).crop_imm(cx, cy, cw, ch).to_rgb8()
    } else {
        rgb
    };

    let mut graded_rgb = resize_lanczos_if_needed(cropped, opts.max_long_edge)?;
    apply_color_grade(&mut graded_rgb, &edit);
    let final_rgb = apply_frame_and_watermark(
        graded_rgb,
        &opts.border,
        &opts.watermark,
        meta,
        job.frame_index,
    );
    let (out_w, out_h) = final_rgb.dimensions();

    let ext = if opts.format.eq_ignore_ascii_case("png") {
        "png"
    } else {
        "jpg"
    };
    let out_name = planned_out_name.to_string();
    let dst_path = opts.output_dir.join(&out_name);
    {
        let file = File::create(&dst_path).map_err(|e| format!("创建导出文件失败: {e}"))?;
        let mut writer = BufWriter::new(file);
        if ext == "png" {
            let mut encoder = PngEncoder::new(&mut writer);
            if let Some(icc) = icc_profile {
                let _ = encoder.set_icc_profile(icc);
            }
            encoder
                .write_image(
                    final_rgb.as_raw(),
                    out_w,
                    out_h,
                    image::ExtendedColorType::Rgb8,
                )
                .map_err(|e| format!("PNG 编码失败: {e}"))?;
        } else {
            let mut encoder = JpegEncoder::new_with_quality(&mut writer, opts.quality.clamp(60, 100));
            if let Some(icc) = icc_profile {
                let _ = encoder.set_icc_profile(icc);
            }
            encoder
                .encode(
                    final_rgb.as_raw(),
                    out_w,
                    out_h,
                    image::ExtendedColorType::Rgb8,
                )
                .map_err(|e| format!("JPG 编码失败: {e}"))?;
        }
    }

    if opts.write_exif {
        write_film_exif(&dst_path, meta);
    }

    Ok(out_name)
}

pub fn run_export_batch<F>(
    jobs: Vec<ExportPhotoJob>,
    meta: ExportRollMeta,
    opts: ExportOptions,
    on_progress: F,
) where
    F: Fn(ExportProgressEvent) + Send + Sync,
{
    let total = jobs.len();
    let out_dir_str = opts.output_dir.to_string_lossy().to_string();
    if let Err(e) = fs::create_dir_all(&opts.output_dir) {
        on_progress(ExportProgressEvent {
            done: 0,
            total,
            current_file: String::new(),
            finished: true,
            output_dir: out_dir_str,
            error: Some(format!("创建导出目录失败: {e}")),
        });
        return;
    }

    let planned_names = plan_unique_export_names(&jobs, &meta, &opts);
    let done = Arc::new(AtomicUsize::new(0));
    let first_error = Arc::new(std::sync::Mutex::new(None::<String>));

    jobs.par_iter().enumerate().for_each(|(idx, job)| {
        let name = match export_single_photo(job, &meta, &opts, &planned_names[idx]) {
            Ok(out_name) => out_name,
            Err(err) => {
                if let Ok(mut guard) = first_error.lock() {
                    if guard.is_none() {
                        *guard = Some(err);
                    }
                }
                job.file_name.clone()
            }
        };
        let current = done.fetch_add(1, Ordering::SeqCst) + 1;
        on_progress(ExportProgressEvent {
            done: current,
            total,
            current_file: name,
            finished: false,
            output_dir: out_dir_str.clone(),
            error: None,
        });
    });

    let err_opt = first_error.lock().ok().and_then(|g| g.clone());
    on_progress(ExportProgressEvent {
        done: total,
        total,
        current_file: String::new(),
        finished: true,
        output_dir: out_dir_str,
        error: err_opt,
    });
}

#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ContactSheetOptions {
    pub output_path: PathBuf,
    pub format: String,
    pub layout_mode: String,
    pub columns: usize,
    pub paper_color: String,
    pub show_header: bool,
    pub show_frame_numbers: bool,
    pub canvas_width: u32,
    #[serde(default = "default_true_cs")]
    pub keep_film_orientation: bool,
    #[serde(default = "default_true_cs")]
    pub show_leader_and_canister: bool,
    #[serde(default = "default_canister_accent")]
    pub film_badge_hex: String,
    #[serde(default)]
    pub rebate_spec: Option<FilmRebatePayload>,
}

fn default_true_cs() -> bool {
    true
}

fn default_canister_accent() -> String {
    "#E5A93B".to_string()
}

fn compute_row_buckets(total: usize, layout_mode: &str, columns: usize) -> Vec<usize> {
    if total == 0 {
        return Vec::new();
    }
    if layout_mode == "auto_5rows" && total >= 10 {
        let rows = 5usize.min(total);
        let base = total / rows;
        let rem = total % rows;
        let mut buckets = Vec::with_capacity(rows);
        for r in 0..rows {
            buckets.push(base + if r < rem { 1 } else { 0 });
        }
        return buckets;
    }
    let cols = columns.clamp(2, 12);
    let mut buckets = Vec::new();
    let mut left = total;
    while left > 0 {
        let take = left.min(cols);
        buckets.push(take);
        left -= take;
    }
    buckets
}

fn render_contact_thumb(
    job: &ExportPhotoJob,
    cell_w: u32,
    cell_h: u32,
    keep_film_orientation: bool,
) -> Option<RgbImage> {
    let img = open_large_image_reader(Path::new(&job.file_path))
        .ok()?
        .decode()
        .ok()?;
    let edit: PhotoEditParams = serde_json::from_str(&job.edit_json).unwrap_or_default();
    let rotated = if keep_film_orientation {
        let (ow, oh) = (img.width(), img.height());
        if oh > ow {
            img.rotate270()
        } else {
            img
        }
    } else {
        match ((job.rotation % 360) + 360) % 360 {
            90 => img.rotate90(),
            180 => img.rotate180(),
            270 => img.rotate270(),
            _ => img,
        }
    };
    let flipped = if edit.flip_h { rotated.fliph() } else { rotated };
    let flipped = if edit.flip_v { flipped.flipv() } else { flipped };
    let mut rgb = flipped.to_rgb8();

    let (w, h) = rgb.dimensions();
    let scale = (cell_w as f64 / w.max(1) as f64).min(cell_h as f64 / h.max(1) as f64);
    let dst_w = ((w as f64 * scale).round() as u32).max(1);
    let dst_h = ((h as f64 * scale).round() as u32).max(1);

    let src_image = Image::from_vec_u8(w, h, rgb.into_raw(), PixelType::U8x3).ok()?;
    let mut dst_image = Image::new(dst_w, dst_h, PixelType::U8x3);
    let mut resizer = Resizer::new();
    let options = ResizeOptions::new().resize_alg(ResizeAlg::Convolution(FilterType::Lanczos3));
    resizer.resize(&src_image, &mut dst_image, &options).ok()?;
    rgb = RgbImage::from_raw(dst_w, dst_h, dst_image.into_vec())?;
    apply_color_grade(&mut rgb, &edit);
    Some(rgb)
}

const FILM_FRAME_W_MM: f32 = 36.0;
const FILM_FRAME_H_MM: f32 = 24.0;
const FILM_SEPTUM_MM: f32 = 2.0;
const FILM_BAND_H_MM: f32 = 5.5;
const FILM_PERF_W_MM: f32 = 1.98;
const FILM_PERF_H_MM: f32 = 2.80;
const FILM_PERF_R_MM: f32 = 0.50;
const FILM_PERF_PITCH_MM: f32 = 4.75;
const FILM_PERF_EDGE_MM: f32 = 1.15;
const FILM_PAD_X_MM: f32 = 3.0;
const FILM_SPEC_CARD_W_MM: f32 = 34.0;

#[allow(clippy::too_many_arguments)]
fn draw_film_spec_card(
    canvas: &mut RgbImage,
    x: u32,
    strip_y: u32,
    strip_h: u32,
    card_w: u32,
    accent: Rgb<u8>,
    film_label: &str,
    frame_count: usize,
) {
    let (cw, ch) = canvas.dimensions();
    let card_bg = Rgb([20, 20, 24]);
    let border_col = Rgb([52, 52, 58]);
    let accent_h = (strip_h as f32 * 0.16).round().max(12.0) as u32;
    let border_t = (strip_h as f32 * 0.012).round().max(2.0) as u32;

    for py in strip_y..(strip_y + strip_h).min(ch) {
        let rel_y = py - strip_y;
        for px in x..(x + card_w).min(cw) {
            let rel_x = px - x;
            let is_border = rel_x < border_t
                || rel_x + border_t >= card_w
                || rel_y < border_t
                || rel_y + border_t >= strip_h;
            if is_border {
                canvas.put_pixel(px, py, border_col);
            } else if rel_y < accent_h {
                canvas.put_pixel(px, py, accent);
            } else {
                canvas.put_pixel(px, py, card_bg);
            }
        }
    }

    let label = if film_label.trim().is_empty() {
        "35MM FILM".to_string()
    } else {
        film_label.trim().to_uppercase()
    };
    let short_lbl: String = label.chars().take(12).collect();
    let sz = (card_w as f32 * 0.115).clamp(13.0, 30.0);
    let tw = measure_mono_text(&short_lbl, sz, sz * 0.04);
    let tx = x as f32 + (card_w as f32 - tw) * 0.5;
    let body_mid_y = strip_y as f32 + accent_h as f32 + (strip_h - accent_h) as f32 * 0.44;
    draw_mono_text(
        canvas,
        &short_lbl,
        tx.max(x as f32 + 10.0),
        body_mid_y,
        sz,
        sz * 0.04,
        Rgb([242, 240, 236]),
    );
    let sub = format!("135 · {}EXP", frame_count);
    let ssz = (sz * 0.72).max(10.0);
    let stw = measure_mono_text(&sub, ssz, ssz * 0.08);
    draw_mono_text(
        canvas,
        &sub,
        x as f32 + (card_w as f32 - stw) * 0.5,
        body_mid_y + sz * 1.42,
        ssz,
        ssz * 0.08,
        Rgb([160, 157, 151]),
    );
}

pub fn render_contact_sheet(
    jobs: Vec<ExportPhotoJob>,
    meta: ExportRollMeta,
    opts: ContactSheetOptions,
) -> Result<String, String> {
    if jobs.is_empty() {
        return Err("没有可拼图的照片".to_string());
    }
    let buckets = compute_row_buckets(jobs.len(), &opts.layout_mode, opts.columns);
    let max_cols = buckets.iter().copied().max().unwrap_or(7).max(1);
    let canvas_w = opts.canvas_width.clamp(1920, 6000);
    let margin_x = (canvas_w as f32 * 0.04).round() as u32;
    let strip_gap_y = (canvas_w as f32 * 0.022).round().max(22.0) as u32;
    let header_h = if opts.show_header {
        (canvas_w as f32 * 0.068).round() as u32
    } else {
        margin_x
    };
    let footer_margin = (margin_x as f32 * 1.25).round() as u32;

    let usable_w = canvas_w.saturating_sub(margin_x * 2);
    let strip_right_edge = canvas_w - margin_x;

    let max_frames_mm = (max_cols as f32) * FILM_FRAME_W_MM
        + (max_cols.saturating_sub(1) as f32) * FILM_SEPTUM_MM;
    let max_strip_mm = FILM_PAD_X_MM * 2.0 + max_frames_mm;
    let px_per_mm = (usable_w as f32) / max_strip_mm;

    let base_frame_w = (FILM_FRAME_W_MM * px_per_mm).round().max(60.0) as u32;
    let frame_h = (FILM_FRAME_H_MM * px_per_mm).round().max(40.0) as u32;
    let band_h = (FILM_BAND_H_MM * px_per_mm).round().max(18.0) as u32;
    let strip_h = frame_h + band_h * 2;
    let septum_x = (FILM_SEPTUM_MM * px_per_mm).round().max(4.0) as u32;
    let strip_pad_x = (FILM_PAD_X_MM * px_per_mm).round().max(6.0) as u32;

    let num_rows = buckets.len() as u32;
    let canvas_h =
        header_h + num_rows * strip_h + num_rows.saturating_sub(1) * strip_gap_y + footer_margin;

    let bg = parse_hex_rgb(&opts.paper_color);
    let lum = 0.2126 * bg.0[0] as f32 + 0.7152 * bg.0[1] as f32 + 0.0722 * bg.0[2] as f32;
    let is_dark = lum < 90.0;
    let text_primary = if is_dark {
        Rgb([242, 240, 236])
    } else {
        Rgb([26, 26, 26])
    };
    let text_muted = if is_dark {
        Rgb([229, 169, 59])
    } else {
        Rgb([110, 106, 98])
    };

    let film_base = Rgb([17, 17, 20]);
    let frame_slot_bg = Rgb([8, 8, 10]);
    let hole_bg = if is_dark {
        Rgb([236, 234, 228])
    } else {
        bg
    };
    let amber = Rgb([229, 169, 59]);
    let accent_rgb = parse_hex_rgb(&opts.film_badge_hex);

    let mut canvas = RgbImage::from_pixel(canvas_w, canvas_h, bg);

    if opts.show_header {
        let title_sz = (canvas_w as f32 * 0.017).clamp(24.0, 68.0);
        let sub_sz = (canvas_w as f32 * 0.0105).clamp(16.0, 42.0);
        let header_title = if !meta.film_stock.trim().is_empty() {
            format!(
                "{}  ·  {}",
                meta.title.trim().to_uppercase(),
                meta.film_stock.trim().to_uppercase()
            )
        } else {
            meta.title.trim().to_uppercase()
        };
        draw_sans_bold_text(
            &mut canvas,
            &header_title,
            margin_x as f32,
            header_h as f32 * 0.62,
            title_sz,
            title_sz * 0.05,
            text_primary,
        );

        let right_parts: Vec<String> = [
            meta.camera.trim().to_string(),
            meta.lens.trim().to_string(),
            format!("{} FRAMES · {} STRIPS", jobs.len(), buckets.len()),
        ]
        .into_iter()
        .filter(|s| !s.is_empty())
        .collect();
        let right_txt = right_parts.join("  ·  ").to_uppercase();
        let rw = measure_mono_text(&right_txt, sub_sz, sub_sz * 0.08);
        draw_mono_text(
            &mut canvas,
            &right_txt,
            (canvas_w - margin_x) as f32 - rw,
            header_h as f32 * 0.62,
            sub_sz,
            sub_sz * 0.08,
            text_muted,
        );
    }

    let decoded: Vec<Option<RgbImage>> = jobs
        .par_iter()
        .map(|job| render_contact_thumb(job, base_frame_w, frame_h, opts.keep_film_orientation))
        .collect();

    let hole_w = (FILM_PERF_W_MM * px_per_mm).max(6.0);
    let hole_h = (FILM_PERF_H_MM * px_per_mm).max(8.0);
    let hole_r = (FILM_PERF_R_MM * px_per_mm).max(1.8);
    let pitch_px = (FILM_PERF_PITCH_MM * px_per_mm).max(12.0);
    let perf_edge_px = FILM_PERF_EDGE_MM * px_per_mm;
    let inner_track_h = (band_h as f32 - perf_edge_px - hole_h).max(8.0);
    let code_sz = (inner_track_h * 0.72).clamp(9.0, 24.0);
    let film_base_custom = opts
        .rebate_spec
        .as_ref()
        .map(|s| parse_hex_rgb(&s.rebate_bg_hex))
        .unwrap_or(film_base);
    let text_raw = opts
        .rebate_spec
        .as_ref()
        .map(|s| parse_hex_rgb(&s.text_color_hex))
        .unwrap_or(amber);
    let text_opacity = opts
        .rebate_spec
        .as_ref()
        .map(|s| s.text_opacity)
        .unwrap_or(0.95);
    let rebate_text_rgb = blend_rgb(text_raw, film_base_custom, text_opacity);
    let rebate_text_dim = blend_rgb(text_raw, film_base_custom, text_opacity * 0.8);
    let is_blank_rebate = opts
        .rebate_spec
        .as_ref()
        .map(|s| s.blank_rebate)
        .unwrap_or(false);
    let top_brand_text = opts
        .rebate_spec
        .as_ref()
        .map(|s| s.top_text.clone())
        .unwrap_or_else(|| meta.film_stock.trim().to_uppercase());

    let mut cursor = 0usize;
    let last_row_idx = buckets.len().saturating_sub(1);
    for (r_idx, &row_count) in buckets.iter().enumerate() {
        let strip_y = header_h + (r_idx as u32) * (strip_h + strip_gap_y);
        let is_last_row = r_idx == last_row_idx;

        let frames_span_w = (row_count as u32) * base_frame_w
            + (row_count as u32).saturating_sub(1) * septum_x;
        let actual_strip_w = (strip_pad_x * 2 + frames_span_w).min(usable_w);
        let strip_x = margin_x;

        for py in strip_y..(strip_y + strip_h).min(canvas_h) {
            for px in strip_x..(strip_x + actual_strip_w).min(canvas_w) {
                canvas.put_pixel(px, py, film_base_custom);
            }
        }

        if let Some(spec) = opts.rebate_spec.as_ref() {
            let line_h = (px_per_mm * 0.22).round().max(1.0) as i32;
            let dash_w = (px_per_mm * 1.4).round().max(4.0) as i32;
            let gap_w = (px_per_mm * 1.0).round().max(3.0) as i32;
            let sx0 = strip_x as i32;
            let sx1 = (strip_x + actual_strip_w) as i32;
            if spec.stripe_preset == "fuji_superia_400" {
                let red = Rgb([201, 59, 48]);
                let green = Rgb([52, 168, 83]);
                let ty = strip_y as i32 + (perf_edge_px * 0.18).round() as i32;
                fill_rect(&mut canvas, sx0, ty, actual_strip_w as i32, line_h, red);
                draw_dashed_hline(&mut canvas, sx0, sx1, ty + line_h + 1, line_h, dash_w, gap_w, green);
                let by = (strip_y + strip_h) as i32 - (perf_edge_px * 0.65).round().max(3.0) as i32;
                fill_rect(&mut canvas, sx0, by, actual_strip_w as i32, line_h, red);
                draw_dashed_hline(&mut canvas, sx0, sx1, by + line_h + 1, line_h, dash_w, gap_w, green);
            } else if spec.stripe_preset == "fuji_c200" {
                let green = Rgb([52, 168, 83]);
                let red = Rgb([217, 69, 58]);
                let by = (strip_y + strip_h) as i32 - (perf_edge_px * 0.85).round().max(4.0) as i32;
                fill_rect(&mut canvas, sx0, by, actual_strip_w as i32, line_h, green);
                draw_dashed_hline(&mut canvas, sx0, sx1, by + line_h + 1, line_h, dash_w, gap_w, red);
                draw_dashed_hline(&mut canvas, sx0, sx1, by + (line_h + 1) * 2, line_h, dash_w, gap_w, red);
            }
        }

        let top_hole_y = strip_y as f32 + perf_edge_px;
        let bot_hole_y = (strip_y + strip_h) as f32 - perf_edge_px - hole_h;
        let top_text_y = top_hole_y + hole_h + inner_track_h * 0.74;
        let bot_text_y = (strip_y + band_h + frame_h) as f32 + inner_track_h * 0.74;

        let num_holes = ((actual_strip_w as f32) / pitch_px).ceil() as usize + 1;
        for i in 0..=num_holes {
            let center_x = strip_x as f32 + i as f32 * pitch_px;
            let hx0 = center_x - hole_w * 0.5;
            let hx1 = center_x + hole_w * 0.5;
            let clamped_x0 = hx0.max(strip_x as f32);
            let clamped_x1 = hx1.min((strip_x + actual_strip_w) as f32);
            if clamped_x1 > clamped_x0 + 1.0 {
                fill_rounded_rect_aa(
                    &mut canvas,
                    clamped_x0,
                    top_hole_y,
                    clamped_x1 - clamped_x0,
                    hole_h,
                    hole_r,
                    hole_bg,
                );
                fill_rounded_rect_aa(
                    &mut canvas,
                    clamped_x0,
                    bot_hole_y,
                    clamped_x1 - clamped_x0,
                    hole_h,
                    hole_r,
                    hole_bg,
                );
            }
        }

        let frame_y = strip_y + band_h;
        let frames_start_x = strip_x + strip_pad_x;
        for c_idx in 0..row_count {
            let fx = frames_start_x + (c_idx as u32) * (base_frame_w + septum_x);
            let frame_no = jobs[cursor].frame_index;

            if opts.show_frame_numbers && !is_blank_rebate {
                if c_idx % 2 == 0 && !top_brand_text.is_empty() {
                    draw_mono_text(
                        &mut canvas,
                        &top_brand_text,
                        fx as f32 + 4.0,
                        top_text_y,
                        code_sz * 0.90,
                        code_sz * 0.14,
                        rebate_text_dim,
                    );
                }
                if let Some(spec) = opts.rebate_spec.as_ref() {
                    let (primary, secondary) = format_rebate_frame_labels(spec, frame_no);
                    if !primary.is_empty() {
                        draw_mono_text(
                            &mut canvas,
                            &primary,
                            fx as f32 + 4.0,
                            bot_text_y,
                            code_sz,
                            code_sz * 0.1,
                            rebate_text_rgb,
                        );
                    }
                    if !secondary.is_empty() {
                        let sw = measure_mono_text(&secondary, code_sz, code_sz * 0.1);
                        draw_mono_text(
                            &mut canvas,
                            &secondary,
                            (fx + base_frame_w) as f32 - sw - 4.0,
                            bot_text_y,
                            code_sz,
                            code_sz * 0.1,
                            rebate_text_rgb,
                        );
                    }
                } else {
                    let bot_lbl = format!("{}A", frame_no);
                    let bw = measure_mono_text(&bot_lbl, code_sz, code_sz * 0.1);
                    draw_mono_text(
                        &mut canvas,
                        &bot_lbl,
                        fx as f32 + (base_frame_w as f32 - bw) * 0.5,
                        bot_text_y,
                        code_sz,
                        code_sz * 0.1,
                        rebate_text_rgb,
                    );
                }
            }

            if let Some(spec) = opts.rebate_spec.as_ref() {
                if (spec.has_dx_barcode || spec.has_keykode_bar) && spec.stripe_preset == "none" {
                    let bar_h = (perf_edge_px * 0.42).round().max(1.0) as i32;
                    let bar_y = (bot_hole_y + hole_h + (perf_edge_px - bar_h as f32) * 0.5).round() as i32;
                    let dx_col = blend_rgb(text_raw, film_base_custom, text_opacity * 0.72);
                    draw_dx_barcode_strip(&mut canvas, fx as i32, base_frame_w as i32, bar_y, bar_h, dx_col);
                }
            }

            for py in frame_y..(frame_y + frame_h).min(canvas_h) {
                for px in fx..(fx + base_frame_w).min(canvas_w) {
                    canvas.put_pixel(px, py, frame_slot_bg);
                }
            }

            if let Some(ref thumb) = decoded[cursor] {
                let (tw, th) = thumb.dimensions();
                let ox = fx + base_frame_w.saturating_sub(tw) / 2;
                let oy = frame_y + frame_h.saturating_sub(th) / 2;
                for y in 0..th {
                    let dy = oy + y;
                    if dy >= canvas_h {
                        break;
                    }
                    for x in 0..tw {
                        let dx = ox + x;
                        if dx >= canvas_w {
                            break;
                        }
                        canvas.put_pixel(dx, dy, *thumb.get_pixel(x, y));
                    }
                }
            }
            cursor += 1;
        }

        if is_last_row && opts.show_leader_and_canister {
            let desired_card_w = (FILM_SPEC_CARD_W_MM * px_per_mm).round() as u32;
            let gap_px = (5.0 * px_per_mm).round().max(14.0) as u32;
            let strip_end_x = strip_x + actual_strip_w;
            let avail_right = strip_right_edge.saturating_sub(strip_end_x + gap_px);
            let card_w = desired_card_w.min(avail_right);
            if card_w >= 80 {
                draw_film_spec_card(
                    &mut canvas,
                    strip_right_edge - card_w,
                    strip_y,
                    strip_h,
                    card_w,
                    accent_rgb,
                    &meta.film_stock,
                    jobs.len(),
                );
            }
        }
    }

    if let Some(parent) = opts.output_path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("创建导出目录失败: {e}"))?;
    }
    let file = File::create(&opts.output_path).map_err(|e| format!("创建印样文件失败: {e}"))?;
    let mut writer = BufWriter::new(file);
    if opts.format.eq_ignore_ascii_case("png") {
        let encoder = PngEncoder::new(&mut writer);
        encoder
            .write_image(
                canvas.as_raw(),
                canvas_w,
                canvas_h,
                image::ExtendedColorType::Rgb8,
            )
            .map_err(|e| format!("PNG 编码失败: {e}"))?;
    } else {
        let mut encoder = JpegEncoder::new_with_quality(&mut writer, 95);
        encoder
            .encode(
                canvas.as_raw(),
                canvas_w,
                canvas_h,
                image::ExtendedColorType::Rgb8,
            )
            .map_err(|e| format!("JPG 编码失败: {e}"))?;
    }

    Ok(opts.output_path.to_string_lossy().to_string())
}

#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PaperPhotoSlot {
    pub photo_id: String,
    pub x: f32,
    pub y: f32,
    pub w: f32,
    pub h: f32,
    #[serde(default = "default_cover_fit")]
    pub fit: String,
}

fn default_cover_fit() -> String {
    "cover".to_string()
}

#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PaperTextItem {
    pub text: String,
    pub x: f32,
    pub y: f32,
    pub font_size_ratio: f32,
    pub font_family: String,
    pub color: String,
    pub align: String,
    #[serde(default)]
    pub letter_spacing: f32,
}

pub struct PaperLayoutOptions {
    pub output_path: PathBuf,
    pub format: String,
    pub paper_w: u32,
    pub paper_h: u32,
    pub paper_color: String,
    pub slots: Vec<PaperPhotoSlot>,
    pub texts: Vec<PaperTextItem>,
}

fn render_slot_image(
    job: &ExportPhotoJob,
    slot_w: u32,
    slot_h: u32,
    fit: &str,
) -> Option<RgbImage> {
    let img = open_large_image_reader(Path::new(&job.file_path))
        .ok()?
        .decode()
        .ok()?;
    let edit: PhotoEditParams = serde_json::from_str(&job.edit_json).unwrap_or_default();

    let rotated = match ((job.rotation % 360) + 360) % 360 {
        90 => img.rotate90(),
        180 => img.rotate180(),
        270 => img.rotate270(),
        _ => img,
    };
    let flipped = if edit.flip_h { rotated.fliph() } else { rotated };
    let flipped = if edit.flip_v { flipped.flipv() } else { flipped };
    let mut rgb = flipped.to_rgb8();
    if edit.straighten.abs() >= 0.01 {
        rgb = straighten_bilinear(&rgb, edit.straighten);
    }

    let (w, h) = rgb.dimensions();
    let cx = (edit.crop_x.clamp(0.0, 0.95) * w as f64).round() as u32;
    let cy = (edit.crop_y.clamp(0.0, 0.95) * h as f64).round() as u32;
    let cw = ((edit.crop_w.clamp(0.05, 1.0) * w as f64).round() as u32)
        .max(1)
        .min(w.saturating_sub(cx).max(1));
    let ch = ((edit.crop_h.clamp(0.05, 1.0) * h as f64).round() as u32)
        .max(1)
        .min(h.saturating_sub(cy).max(1));
    if cx > 0 || cy > 0 || cw < w || ch < h {
        rgb = DynamicImage::ImageRgb8(rgb).crop_imm(cx, cy, cw, ch).to_rgb8();
    }

    let (sw, sh) = rgb.dimensions();
    let (dst_w, dst_h) = if fit == "contain" {
        let scale = (slot_w as f64 / sw.max(1) as f64).min(slot_h as f64 / sh.max(1) as f64);
        (
            ((sw as f64 * scale).round() as u32).max(1),
            ((sh as f64 * scale).round() as u32).max(1),
        )
    } else {
        let scale = (slot_w as f64 / sw.max(1) as f64).max(slot_h as f64 / sh.max(1) as f64);
        (
            ((sw as f64 * scale).round() as u32).max(slot_w),
            ((sh as f64 * scale).round() as u32).max(slot_h),
        )
    };

    let src_image = Image::from_vec_u8(sw, sh, rgb.into_raw(), PixelType::U8x3).ok()?;
    let mut dst_image = Image::new(dst_w, dst_h, PixelType::U8x3);
    let mut resizer = Resizer::new();
    let options = ResizeOptions::new().resize_alg(ResizeAlg::Convolution(FilterType::Lanczos3));
    resizer.resize(&src_image, &mut dst_image, &options).ok()?;
    let mut out = RgbImage::from_raw(dst_w, dst_h, dst_image.into_vec())?;
    apply_color_grade(&mut out, &edit);

    if fit != "contain" && (dst_w > slot_w || dst_h > slot_h) {
        let ox = dst_w.saturating_sub(slot_w) / 2;
        let oy = dst_h.saturating_sub(slot_h) / 2;
        out = DynamicImage::ImageRgb8(out)
            .crop_imm(ox, oy, slot_w.min(dst_w - ox), slot_h.min(dst_h - oy))
            .to_rgb8();
    }
    Some(out)
}

type RenderedPaperSlot = Option<(u32, u32, u32, u32, RgbImage)>;

pub fn render_paper_layout(
    jobs_map: std::collections::HashMap<String, ExportPhotoJob>,
    opts: PaperLayoutOptions,
) -> Result<String, String> {
    let pw = opts.paper_w.clamp(1000, 6000);
    let ph = opts.paper_h.clamp(1000, 6000);
    let bg = parse_hex_rgb(&opts.paper_color);
    let mut canvas = RgbImage::from_pixel(pw, ph, bg);

    let rendered_slots: Vec<RenderedPaperSlot> = opts
        .slots
        .par_iter()
        .map(|slot| {
            let job = jobs_map.get(&slot.photo_id)?;
            let sx = (slot.x.clamp(0.0, 0.98) * pw as f32).round() as u32;
            let sy = (slot.y.clamp(0.0, 0.98) * ph as f32).round() as u32;
            let sw = ((slot.w.clamp(0.02, 1.0) * pw as f32).round() as u32)
                .max(4)
                .min(pw.saturating_sub(sx).max(1));
            let sh = ((slot.h.clamp(0.02, 1.0) * ph as f32).round() as u32)
                .max(4)
                .min(ph.saturating_sub(sy).max(1));
            let img = render_slot_image(job, sw, sh, &slot.fit)?;
            Some((sx, sy, sw, sh, img))
        })
        .collect();

    for item in rendered_slots.into_iter().flatten() {
        let (sx, sy, sw, sh, img) = item;
        let (iw, ih) = img.dimensions();
        let ox = sx + sw.saturating_sub(iw) / 2;
        let oy = sy + sh.saturating_sub(ih) / 2;
        for y in 0..ih {
            let dy = oy + y;
            if dy >= ph {
                break;
            }
            for x in 0..iw {
                let dx = ox + x;
                if dx >= pw {
                    break;
                }
                canvas.put_pixel(dx, dy, *img.get_pixel(x, y));
            }
        }
    }

    for item in &opts.texts {
        if item.text.trim().is_empty() {
            continue;
        }
        let size_px = (item.font_size_ratio.clamp(0.008, 0.14) * pw as f32).max(14.0);
        let tracking = size_px * item.letter_spacing.clamp(0.0, 0.4);
        let color = parse_hex_rgb(&item.color);
        let anchor_x = item.x.clamp(0.0, 1.0) * pw as f32;
        let start_y = item.y.clamp(0.0, 1.0) * ph as f32 + size_px * 0.85;
        let line_h = size_px * 1.42;

        for (line_idx, line) in item.text.lines().enumerate() {
            if line.is_empty() {
                continue;
            }
            let tw = measure_styled_text(&item.font_family, line, size_px, tracking);
            let draw_x = match item.align.as_str() {
                "center" => anchor_x - tw * 0.5,
                "right" => anchor_x - tw,
                _ => anchor_x,
            };
            draw_styled_text(
                &mut canvas,
                &item.font_family,
                line,
                draw_x,
                start_y + (line_idx as f32) * line_h,
                size_px,
                tracking,
                color,
            );
        }
    }

    if let Some(parent) = opts.output_path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("创建导出目录失败: {e}"))?;
    }
    let file = File::create(&opts.output_path).map_err(|e| format!("创建排版文件失败: {e}"))?;
    let mut writer = BufWriter::new(file);
    if opts.format.eq_ignore_ascii_case("png") {
        let encoder = PngEncoder::new(&mut writer);
        encoder
            .write_image(canvas.as_raw(), pw, ph, image::ExtendedColorType::Rgb8)
            .map_err(|e| format!("PNG 编码失败: {e}"))?;
    } else {
        let mut encoder = JpegEncoder::new_with_quality(&mut writer, 95);
        encoder
            .encode(canvas.as_raw(), pw, ph, image::ExtendedColorType::Rgb8)
            .map_err(|e| format!("JPG 编码失败: {e}"))?;
    }

    Ok(opts.output_path.to_string_lossy().to_string())
}

fn fnv1a_64_str(seed: u64, s: &str) -> u64 {
    let mut h = seed;
    for b in s.as_bytes() {
        h ^= *b as u64;
        h = h.wrapping_mul(0x100000001b3);
    }
    h
}

fn fnv1a_64_f64(seed: u64, v: f64) -> u64 {
    let normalized = if v.abs() < 1e-9 { 0.0 } else { v };
    let mut h = seed;
    for b in normalized.to_bits().to_le_bytes() {
        h ^= b as u64;
        h = h.wrapping_mul(0x100000001b3);
    }
    h
}

fn has_thumb_visual_edits(edit: &PhotoEditParams) -> bool {
    edit.flip_h
        || edit.flip_v
        || edit.invert
        || edit.neg_enabled
        || edit.temperature.abs() > 0.01
        || edit.tint.abs() > 0.01
        || edit.exposure.abs() > 0.005
        || edit.highlights.abs() > 0.01
        || edit.shadows.abs() > 0.01
        || edit.contrast.abs() > 0.01
        || edit.vibrance.abs() > 0.01
        || is_curve_modified(&edit.curve_rgb)
        || is_curve_modified(&edit.curve_r)
        || is_curve_modified(&edit.curve_g)
        || is_curve_modified(&edit.curve_b)
}

fn thumb_edit_signature(edit: &PhotoEditParams) -> u64 {
    let mut h = 0xcbf29ce484222325u64;
    h = fnv1a_64_str(h, "grade_v2");
    h = fnv1a_64_str(h, if edit.flip_h { "fh1" } else { "fh0" });
    h = fnv1a_64_str(h, if edit.flip_v { "fv1" } else { "fv0" });
    h = fnv1a_64_str(h, if edit.invert { "inv1" } else { "inv0" });
    h = fnv1a_64_str(h, if edit.neg_enabled { "neg1" } else { "neg0" });
    h = fnv1a_64_str(h, &edit.neg_mode.to_ascii_lowercase());
    h = fnv1a_64_f64(h, (edit.temperature * 100.0).round() / 100.0);
    h = fnv1a_64_f64(h, (edit.tint * 100.0).round() / 100.0);
    h = fnv1a_64_f64(h, (edit.exposure * 1000.0).round() / 1000.0);
    h = fnv1a_64_f64(h, (edit.highlights * 100.0).round() / 100.0);
    h = fnv1a_64_f64(h, (edit.shadows * 100.0).round() / 100.0);
    h = fnv1a_64_f64(h, (edit.contrast * 100.0).round() / 100.0);
    h = fnv1a_64_f64(h, (edit.vibrance * 100.0).round() / 100.0);
    for c in &edit.neg_base_rgb {
        h = fnv1a_64_f64(h, (*c * 10000.0).round() / 10000.0);
    }
    for c in &edit.neg_d_low {
        h = fnv1a_64_f64(h, (*c * 10000.0).round() / 10000.0);
    }
    for c in &edit.neg_d_high {
        h = fnv1a_64_f64(h, (*c * 10000.0).round() / 10000.0);
    }
    h = fnv1a_64_f64(h, (edit.neg_gamma * 1000.0).round() / 1000.0);
    h = fnv1a_64_f64(h, (edit.neg_black * 1000.0).round() / 1000.0);
    h = fnv1a_64_f64(h, (edit.neg_roll * 100.0).round() / 100.0);
    for curve in [&edit.curve_rgb, &edit.curve_r, &edit.curve_g, &edit.curve_b] {
        h = fnv1a_64_f64(h, curve.len() as f64);
        for pt in curve {
            h = fnv1a_64_f64(h, (pt[0] * 10000.0).round() / 10000.0);
            h = fnv1a_64_f64(h, (pt[1] * 10000.0).round() / 10000.0);
        }
    }
    h
}

fn cleanup_stale_rendered_thumbs(dir: &Path, photo_id: &str, keep_name: Option<&str>) {
    let prefix = format!("{photo_id}_");
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let fname = entry.file_name();
        let name = fname.to_string_lossy();
        if name.starts_with(&prefix) && name.ends_with(".jpg") {
            if let Some(keep) = keep_name {
                if name == keep {
                    continue;
                }
            }
            let _ = fs::remove_file(entry.path());
        }
    }
}

/// Generates (or reuses) a derived 360px thumbnail with color grading, negative inversion,
/// tone curve, and H/V flips baked in. Does NOT bake 90/180/270° rotation because frontend
/// thumbnail views apply CSS rotation uniformly.
pub fn ensure_rendered_thumb(
    cache_dir: &Path,
    photo_id: &str,
    raw_thumb_path: &Path,
    edit_json: &str,
) -> Option<PathBuf> {
    let edit: PhotoEditParams = serde_json::from_str(edit_json).unwrap_or_default();
    let dir = cache_dir.join("rendered_thumb");

    if !has_thumb_visual_edits(&edit) {
        if dir.exists() {
            cleanup_stale_rendered_thumbs(&dir, photo_id, None);
        }
        return None;
    }

    if !raw_thumb_path.exists() {
        return None;
    }

    let sig = thumb_edit_signature(&edit);
    let file_name = format!("{photo_id}_{sig:016x}.jpg");
    let target = dir.join(&file_name);
    if target.exists() {
        return Some(target);
    }

    fs::create_dir_all(&dir).ok()?;
    let img = ImageReader::open(raw_thumb_path)
        .ok()?
        .with_guessed_format()
        .ok()?
        .decode()
        .ok()?;
    let mut rgb = img.to_rgb8();

    if edit.flip_h {
        rgb = image::imageops::flip_horizontal(&rgb);
    }
    if edit.flip_v {
        rgb = image::imageops::flip_vertical(&rgb);
    }
    apply_color_grade(&mut rgb, &edit);

    let (w, h) = rgb.dimensions();
    let tmp_name = format!(".{photo_id}_{sig:016x}.tmp.jpg");
    let tmp_path = dir.join(tmp_name);
    {
        let file = File::create(&tmp_path).ok()?;
        let mut writer = BufWriter::new(file);
        let mut encoder = JpegEncoder::new_with_quality(&mut writer, 86);
        encoder
            .encode(rgb.as_raw(), w, h, image::ExtendedColorType::Rgb8)
            .ok()?;
    }
    if fs::rename(&tmp_path, &target).is_err() {
        let _ = fs::remove_file(&tmp_path);
        return None;
    }
    cleanup_stale_rendered_thumbs(&dir, photo_id, Some(&file_name));
    Some(target)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tone_curve_identity_lifted_black_and_monotone_s_curve() {
        let id = default_identity_curve();
        assert!(!is_curve_modified(&id));
        for i in 0..=10 {
            let x = i as f64 / 10.0;
            assert!((eval_monotone_curve(x, &id) - x).abs() < 1e-6);
        }

        let lifted = vec![[0.0, 0.12], [0.5, 0.5], [1.0, 0.96]];
        assert!(is_curve_modified(&lifted));
        assert!((eval_monotone_curve(0.0, &lifted) - 0.12).abs() < 1e-6);
        assert!((eval_monotone_curve(1.0, &lifted) - 0.96).abs() < 1e-6);

        let s_curve = vec![[0.0, 0.0], [0.25, 0.18], [0.75, 0.84], [1.0, 1.0]];
        let mut prev = -1.0;
        for i in 0..=50 {
            let x = i as f64 / 50.0;
            let y = eval_monotone_curve(x, &s_curve);
            assert!((0.0..=1.0).contains(&y));
            assert!(y + 1e-6 >= prev, "non-monotonic at x={x}: {y} < {prev}");
            prev = y;
        }
    }

    #[test]
    fn rendered_thumb_generates_and_cleans_up_on_reset() {
        let tmp_cache = std::env::temp_dir().join("flimini_test_rendered_thumb_cache");
        let _ = fs::remove_dir_all(&tmp_cache);
        let raw_dir = tmp_cache.join("thumb");
        fs::create_dir_all(&raw_dir).unwrap();
        let raw_path = raw_dir.join("p1.jpg");
        let src = RgbImage::from_pixel(32, 24, Rgb([210, 40, 30]));
        src.save(&raw_path).unwrap();

        // Inverted edit produces derived thumb with inverted brightness
        let derived = ensure_rendered_thumb(&tmp_cache, "p1", &raw_path, r#"{"invert":true}"#)
            .expect("derived thumb should be created");
        assert!(derived.exists());
        let decoded = ImageReader::open(&derived).unwrap().decode().unwrap().to_rgb8();
        let px = decoded.get_pixel(16, 12).0;
        assert!(px[0] < 80 && px[1] > 180 && px[2] > 180, "unexpected inverted px: {:?}", px);

        // Reset edit removes derived thumb and returns None
        let after_reset = ensure_rendered_thumb(&tmp_cache, "p1", &raw_path, "{}");
        assert!(after_reset.is_none());
        assert!(!derived.exists());

        let _ = fs::remove_dir_all(&tmp_cache);
    }

    #[test]
    fn anchored_tone_curve_and_perceptual_vibrance() {
        // Pure black and pure white remain strictly anchored even under extreme sliders
        assert_eq!(eval_tone_curve(0.0, 0.0, -100.0, 100.0, 0.0), 0.0);
        assert_eq!(eval_tone_curve(1.0, 0.0, -100.0, 100.0, 0.0), 1.0);

        // Dark midtones lift cleanly with positive shadows
        assert!(eval_tone_curve(0.2, 0.0, 0.0, 60.0, 0.0) > 0.25);

        // Monotonicity across 0..=100 for strong shadows and highlights
        let mut prev = -1.0;
        for i in 0..=100 {
            let x = i as f64 / 100.0;
            let y = eval_tone_curve(x, 0.0, -100.0, 100.0, 0.0);
            assert!(y + 1e-9 >= prev, "non-monotonic at x={x}: {y} < {prev}");
            prev = y;
        }

        // Perceptual vibrance boosts low-sat cool tones more strongly (relative to initial chroma)
        // than already-saturated colors and skin tones
        let chroma_ratio = |rgb: (f64, f64, f64)| -> f64 {
            let c0 = rgb.0.max(rgb.1).max(rgb.2) - rgb.0.min(rgb.1).min(rgb.2);
            let out = apply_vibrance(rgb.0, rgb.1, rgb.2, 50.0, false);
            let c1 = out.0.max(out.1).max(out.2) - out.0.min(out.1).min(out.2);
            (c1 - c0) / c0
        };
        let cool_gain = chroma_ratio((0.35, 0.40, 0.45));
        let vivid_gain = chroma_ratio((0.95, 0.20, 0.10));
        let skin_gain = chroma_ratio((0.75, 0.56, 0.44));
        assert!(cool_gain > vivid_gain, "cool {cool_gain} should exceed vivid {vivid_gain}");
        assert!(cool_gain > skin_gain, "cool {cool_gain} should exceed skin {skin_gain}");
    }

    #[test]
    fn auto_enhance_scene_classification_and_restraint() {
        // 1. Night sky + bright rocket plume (75% near-black, 25% bright warm white-hot core)
        let night = RgbImage::from_fn(100, 100, |_x, y| {
            if y < 75 {
                Rgb([4, 5, 8])
            } else {
                Rgb([255, 250, 232])
            }
        });
        let r_night = analyze_auto_enhance_rgb(&night, false).unwrap();
        assert_eq!(r_night.scene_label, "夜景低调");
        assert_eq!(r_night.exposure, 0.0);
        assert_eq!(r_night.shadows, 0.0);
        assert!(r_night.highlights < 0.0);
        assert_eq!(r_night.temperature, 0.0);

        // 2. Snowy high-key scene (60% bright snow, 40% mid-cool shadow)
        let snow = RgbImage::from_fn(100, 100, |_x, y| {
            if y < 60 {
                Rgb([225, 228, 232])
            } else {
                Rgb([140, 150, 165])
            }
        });
        let r_snow = analyze_auto_enhance_rgb(&snow, false).unwrap();
        assert_eq!(r_snow.scene_label, "雪景高调");
        assert_eq!(r_snow.exposure, 0.0);

        // 3. Well-balanced gradient scene (0.05..0.90 with moderate color)
        let balanced = RgbImage::from_fn(100, 100, |x, _y| {
            let t = x as f64 / 99.0;
            let v = 0.05 + t * 0.85;
            let r = (v * 1.08).min(1.0);
            let g = v;
            let b = (v * 0.92).max(0.0);
            Rgb([(r * 255.0) as u8, (g * 255.0) as u8, (b * 255.0) as u8])
        });
        let r_bal = analyze_auto_enhance_rgb(&balanced, false).unwrap();
        assert_eq!(r_bal.scene_label, "均衡原片");
        assert_eq!(r_bal.exposure, 0.0);
        assert_eq!(r_bal.shadows, 0.0);
        assert_eq!(r_bal.highlights, 0.0);
        assert_eq!(r_bal.contrast, 0.0);

        // 4. Hazy low-contrast scan (0.22..0.58, low chroma)
        let hazy = RgbImage::from_fn(100, 100, |x, _y| {
            let t = x as f64 / 99.0;
            let v = (0.22 + t * 0.36) * 255.0;
            Rgb([(v + 8.0) as u8, v as u8, (v - 6.0) as u8])
        });
        let r_hazy = analyze_auto_enhance_rgb(&hazy, false).unwrap();
        assert_eq!(r_hazy.scene_label, "偏灰低反差");
        assert!(r_hazy.shadows < 0.0);
        assert!(r_hazy.contrast > 0.0);
        assert!(r_hazy.vibrance > 0.0);

        // 5. Underexposed dark daytime shot (0.02..0.44)
        let under = RgbImage::from_fn(100, 100, |x, _y| {
            let t = x as f64 / 99.0;
            let v = (0.02 + t * 0.42) * 255.0;
            Rgb([v as u8, v as u8, v as u8])
        });
        let r_under = analyze_auto_enhance_rgb(&under, false).unwrap();
        assert_eq!(r_under.scene_label, "欠曝暗调");
        assert!(r_under.exposure > 0.15);
        assert!(r_under.shadows > 0.0);
    }
}
