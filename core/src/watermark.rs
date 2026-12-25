use crate::export::{BorderConfig, ExportRollMeta};
use ab_glyph::{Font, FontRef, FontVec, PxScale, ScaleFont};
use image::imageops::FilterType;
use image::{ImageReader, Rgb, RgbImage, RgbaImage};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::Path;
use std::sync::OnceLock;

static FONT_SANS_BOLD_BYTES: &[u8] = include_bytes!("../assets/fonts/IBMPlexSans-SemiBold.ttf");
static FONT_SANS_REG_BYTES: &[u8] = include_bytes!("../assets/fonts/IBMPlexSans-Regular.ttf");
static FONT_MONO_BYTES: &[u8] = include_bytes!("../assets/fonts/IBMPlexMono-Medium.ttf");
static FONT_SERIF_BYTES: &[u8] = include_bytes!("../assets/fonts/DMSerifDisplay-Regular.ttf");

struct FontPack {
    sans_bold: FontRef<'static>,
    sans_reg: FontRef<'static>,
    mono: FontRef<'static>,
    serif: FontRef<'static>,
    cjk_fallback: Option<FontVec>,
}

static FONTS: OnceLock<FontPack> = OnceLock::new();

fn load_system_cjk_font() -> Option<FontVec> {
    let candidates = [
        r"C:\Windows\Fonts\msyh.ttc",
        r"C:\Windows\Fonts\msyhbd.ttc",
        r"C:\Windows\Fonts\simhei.ttf",
        r"C:\Windows\Fonts\simsun.ttc",
        "/System/Library/Fonts/PingFang.ttc",
        "/System/Library/Fonts/Hiragino Sans GB.ttc",
        "/System/Library/Fonts/STHeiti Medium.ttc",
        "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
    ];
    for p in candidates {
        if let Ok(bytes) = fs::read(p) {
            if let Ok(fv) = FontVec::try_from_vec_and_index(bytes, 0) {
                return Some(fv);
            }
        }
    }
    None
}

fn fonts() -> &'static FontPack {
    FONTS.get_or_init(|| FontPack {
        sans_bold: FontRef::try_from_slice(FONT_SANS_BOLD_BYTES).expect("sans_bold font"),
        sans_reg: FontRef::try_from_slice(FONT_SANS_REG_BYTES).expect("sans_reg font"),
        mono: FontRef::try_from_slice(FONT_MONO_BYTES).expect("mono font"),
        serif: FontRef::try_from_slice(FONT_SERIF_BYTES).expect("serif font"),
        cjk_fallback: load_system_cjk_font(),
    })
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FilmRebatePayload {
    #[serde(default = "default_rebate_bg")]
    pub rebate_bg_hex: String,
    #[serde(default = "default_rebate_text")]
    pub text_color_hex: String,
    #[serde(default = "default_rebate_opacity")]
    pub text_opacity: f32,
    #[serde(default)]
    pub top_text: String,
    #[serde(default)]
    pub emulsion_code: String,
    #[serde(default)]
    pub blank_rebate: bool,
    #[serde(default = "default_frame_style")]
    pub frame_style: String,
    #[serde(default)]
    pub pointer_symbol: String,
    #[serde(default)]
    pub has_dx_barcode: bool,
    #[serde(default)]
    pub has_keykode_bar: bool,
    #[serde(default = "default_stripe_preset")]
    pub stripe_preset: String,
}

fn default_rebate_bg() -> String {
    "#12100E".to_string()
}

fn default_rebate_text() -> String {
    "#F0AF48".to_string()
}

fn default_rebate_opacity() -> f32 {
    0.95
}

fn default_frame_style() -> String {
    "standard_a".to_string()
}

fn default_stripe_preset() -> String {
    "none".to_string()
}

impl Default for FilmRebatePayload {
    fn default() -> Self {
        Self {
            rebate_bg_hex: default_rebate_bg(),
            text_color_hex: default_rebate_text(),
            text_opacity: default_rebate_opacity(),
            top_text: String::new(),
            emulsion_code: String::new(),
            blank_rebate: false,
            frame_style: default_frame_style(),
            pointer_symbol: String::new(),
            has_dx_barcode: false,
            has_keykode_bar: false,
            stripe_preset: default_stripe_preset(),
        }
    }
}

pub fn blend_rgb(fg: Rgb<u8>, bg: Rgb<u8>, alpha: f32) -> Rgb<u8> {
    let a = alpha.clamp(0.0, 1.0);
    let r = (fg[0] as f32 * a + bg[0] as f32 * (1.0 - a)).round() as u8;
    let g = (fg[1] as f32 * a + bg[1] as f32 * (1.0 - a)).round() as u8;
    let b = (fg[2] as f32 * a + bg[2] as f32 * (1.0 - a)).round() as u8;
    Rgb([r, g, b])
}

pub fn draw_dashed_hline(
    canvas: &mut RgbImage,
    x0: i32,
    x1: i32,
    y: i32,
    h: i32,
    dash_w: i32,
    gap_w: i32,
    color: Rgb<u8>,
) {
    let step = (dash_w + gap_w).max(2);
    let mut x = x0;
    while x < x1 {
        let w = dash_w.min(x1 - x);
        fill_rect(canvas, x, y, w, h.max(1), color);
        x += step;
    }
}

pub fn draw_dx_barcode_strip(
    canvas: &mut RgbImage,
    x0: i32,
    width: i32,
    y: i32,
    h: i32,
    color: Rgb<u8>,
) {
    let bar_h = h.max(2);
    let unit = ((width as f32) / 96.0).max(1.5);
    let pattern: [f32; 7] = [3.5, 1.0, 2.0, 1.0, 2.8, 1.4, 2.2];
    for seg in 0..2 {
        let mut cx = if seg == 0 {
            x0 as f32
        } else {
            (x0 + width) as f32 - unit * 22.0
        };
        for &w_mul in &pattern {
            let bw = (w_mul * unit).round().max(1.0) as i32;
            fill_rect(canvas, cx.round() as i32, y, bw, bar_h, color);
            cx += (w_mul + 1.1) * unit;
        }
    }
}

pub fn format_rebate_frame_labels(
    spec: &FilmRebatePayload,
    frame_index: i64,
) -> (String, String) {
    if spec.blank_rebate || spec.frame_style == "none" {
        return (String::new(), String::new());
    }
    let idx = frame_index.max(1) as usize;
    match spec.frame_style.as_str() {
        "keykode" => {
            let foot = format!("{:04}", 1400 + idx * 2);
            let primary = if spec.pointer_symbol.is_empty() {
                format!("KJ {}", foot)
            } else {
                format!("{} KJ {}", spec.pointer_symbol, foot)
            };
            let secondary = format!("+{:02}", (idx * 4) % 16);
            (primary, secondary)
        }
        "seq_120" => {
            let num = ((idx.saturating_sub(1)) % 19) + 1;
            let primary = if spec.pointer_symbol.is_empty() {
                format!("{}", num)
            } else {
                format!("{} {}", spec.pointer_symbol, num)
            };
            (primary, spec.emulsion_code.clone())
        }
        _ => {
            let primary = if spec.pointer_symbol.is_empty() {
                format!("{}", idx)
            } else {
                format!("{} {}", spec.pointer_symbol, idx)
            };
            let secondary = format!("{}A", idx);
            (primary, secondary)
        }
    }
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WatermarkConfig {
    #[serde(default)]
    pub enabled: bool,
    #[serde(default = "default_wm_style")]
    pub style: String,
    #[serde(default = "default_true")]
    pub show_camera: bool,
    #[serde(default = "default_true")]
    pub show_lens: bool,
    #[serde(default = "default_true")]
    pub show_film: bool,
    #[serde(default = "default_true")]
    pub show_accent_bar: bool,
    #[serde(default = "default_badge_hex")]
    pub film_badge_hex: String,
    #[serde(default)]
    pub custom_note: String,
    #[serde(default)]
    pub custom_emblem_path: Option<String>,
    #[serde(default = "default_true")]
    pub emblem_auto_invert: bool,
    #[serde(default)]
    pub rebate_spec: Option<FilmRebatePayload>,
}

fn default_wm_style() -> String {
    "split_bar".to_string()
}

fn default_true() -> bool {
    true
}

fn default_badge_hex() -> String {
    "#E07A2F".to_string()
}

impl Default for WatermarkConfig {
    fn default() -> Self {
        Self {
            enabled: false,
            style: default_wm_style(),
            show_camera: true,
            show_lens: true,
            show_film: true,
            show_accent_bar: true,
            film_badge_hex: default_badge_hex(),
            custom_note: String::new(),
            custom_emblem_path: None,
            emblem_auto_invert: true,
            rebate_spec: None,
        }
    }
}

pub fn parse_hex_rgb(hex: &str) -> Rgb<u8> {
    let clean = hex.trim().trim_start_matches('#');
    if clean.len() == 6 {
        if let (Ok(r), Ok(g), Ok(b)) = (
            u8::from_str_radix(&clean[0..2], 16),
            u8::from_str_radix(&clean[2..4], 16),
            u8::from_str_radix(&clean[4..6], 16),
        ) {
            return Rgb([r, g, b]);
        }
    }
    Rgb([255, 255, 255])
}

struct PaperPalette {
    bg: Rgb<u8>,
    primary: Rgb<u8>,
    secondary: Rgb<u8>,
    muted: Rgb<u8>,
    is_dark: bool,
}

fn palette_for_paper(hex: &str) -> PaperPalette {
    let bg = parse_hex_rgb(hex);
    let lum = 0.2126 * bg.0[0] as f32 + 0.7152 * bg.0[1] as f32 + 0.0722 * bg.0[2] as f32;
    if lum < 90.0 {
        PaperPalette {
            bg,
            primary: Rgb([242, 240, 236]),
            secondary: Rgb([160, 157, 151]),
            muted: Rgb([115, 112, 107]),
            is_dark: true,
        }
    } else if bg.0[0] > 240 && bg.0[2] < 245 && bg.0[0] > bg.0[2] {
        PaperPalette {
            bg,
            primary: Rgb([38, 35, 32]),
            secondary: Rgb([110, 104, 96]),
            muted: Rgb([138, 131, 122]),
            is_dark: false,
        }
    } else {
        PaperPalette {
            bg,
            primary: Rgb([26, 26, 26]),
            secondary: Rgb([102, 102, 102]),
            muted: Rgb([140, 140, 140]),
            is_dark: false,
        }
    }
}

fn measure_text(font: &FontRef<'static>, text: &str, size_px: f32, tracking: f32) -> f32 {
    let scale = PxScale::from(size_px);
    let scaled = font.as_scaled(scale);
    let cjk = fonts().cjk_fallback.as_ref();
    let mut width = 0.0f32;
    let mut prev_primary = None;

    for (idx, ch) in text.chars().enumerate() {
        if idx > 0 {
            width += tracking;
        }
        let gid = font.glyph_id(ch);
        if gid.0 != 0 || ch.is_whitespace() {
            if let Some(p) = prev_primary {
                width += scaled.kern(p, gid);
            }
            width += scaled.h_advance(gid);
            prev_primary = Some(gid);
        } else if let Some(fb) = cjk {
            let fb_scaled = fb.as_scaled(scale);
            let fb_gid = fb.glyph_id(ch);
            width += fb_scaled.h_advance(fb_gid);
            prev_primary = None;
        } else {
            width += scaled.h_advance(gid);
            prev_primary = Some(gid);
        }
    }
    width
}

fn blend_pixel(canvas: &mut RgbImage, x: i32, y: i32, color: Rgb<u8>, alpha: f32) {
    if x < 0 || y < 0 || alpha <= 0.002 {
        return;
    }
    let (cw, ch) = canvas.dimensions();
    let ux = x as u32;
    let uy = y as u32;
    if ux >= cw || uy >= ch {
        return;
    }
    let a = alpha.clamp(0.0, 1.0);
    let dst = canvas.get_pixel_mut(ux, uy);
    for c in 0..3 {
        let out = dst.0[c] as f32 * (1.0 - a) + color.0[c] as f32 * a;
        dst.0[c] = out.round().clamp(0.0, 255.0) as u8;
    }
}

#[allow(clippy::too_many_arguments)]
fn draw_text(
    canvas: &mut RgbImage,
    font: &FontRef<'static>,
    text: &str,
    x: f32,
    baseline_y: f32,
    size_px: f32,
    tracking: f32,
    color: Rgb<u8>,
) {
    if text.is_empty() || size_px < 4.0 {
        return;
    }
    let scale = PxScale::from(size_px);
    let scaled = font.as_scaled(scale);
    let cjk = fonts().cjk_fallback.as_ref();
    let mut cursor_x = x;
    let mut prev_primary = None;

    for (idx, ch) in text.chars().enumerate() {
        if idx > 0 {
            cursor_x += tracking;
        }
        let gid = font.glyph_id(ch);
        if gid.0 != 0 || ch.is_whitespace() {
            if let Some(p) = prev_primary {
                cursor_x += scaled.kern(p, gid);
            }
            let glyph = gid.with_scale_and_position(scale, ab_glyph::point(cursor_x, baseline_y));
            if let Some(outlined) = font.outline_glyph(glyph) {
                let bounds = outlined.px_bounds();
                let min_x = bounds.min.x.floor() as i32;
                let min_y = bounds.min.y.floor() as i32;
                outlined.draw(|gx, gy, cov| {
                    blend_pixel(canvas, min_x + gx as i32, min_y + gy as i32, color, cov);
                });
            }
            cursor_x += scaled.h_advance(gid);
            prev_primary = Some(gid);
        } else if let Some(fb) = cjk {
            let fb_scaled = fb.as_scaled(scale);
            let fb_gid = fb.glyph_id(ch);
            let glyph =
                fb_gid.with_scale_and_position(scale, ab_glyph::point(cursor_x, baseline_y));
            if let Some(outlined) = fb.outline_glyph(glyph) {
                let bounds = outlined.px_bounds();
                let min_x = bounds.min.x.floor() as i32;
                let min_y = bounds.min.y.floor() as i32;
                outlined.draw(|gx, gy, cov| {
                    blend_pixel(canvas, min_x + gx as i32, min_y + gy as i32, color, cov);
                });
            }
            cursor_x += fb_scaled.h_advance(fb_gid);
            prev_primary = None;
        } else {
            let glyph = gid.with_scale_and_position(scale, ab_glyph::point(cursor_x, baseline_y));
            if let Some(outlined) = font.outline_glyph(glyph) {
                let bounds = outlined.px_bounds();
                let min_x = bounds.min.x.floor() as i32;
                let min_y = bounds.min.y.floor() as i32;
                outlined.draw(|gx, gy, cov| {
                    blend_pixel(canvas, min_x + gx as i32, min_y + gy as i32, color, cov);
                });
            }
            cursor_x += scaled.h_advance(gid);
            prev_primary = Some(gid);
        }
    }
}

pub fn fill_rounded_rect_aa(
    canvas: &mut RgbImage,
    x: f32,
    y: f32,
    w: f32,
    h: f32,
    radius: f32,
    color: Rgb<u8>,
) {
    if w <= 1.0 || h <= 1.0 {
        return;
    }
    let (cw, ch) = canvas.dimensions();
    let r = radius.min(w * 0.5).min(h * 0.5).max(0.5);
    let x0 = (x.floor() as i32 - 1).max(0);
    let y0 = (y.floor() as i32 - 1).max(0);
    let x1 = ((x + w).ceil() as i32 + 1).min(cw as i32 - 1);
    let y1 = ((y + h).ceil() as i32 + 1).min(ch as i32 - 1);

    let cx = x + w * 0.5;
    let cy = y + h * 0.5;
    let hx = w * 0.5 - r;
    let hy = h * 0.5 - r;

    for py in y0..=y1 {
        let dy = ((py as f32 + 0.5) - cy).abs() - hy;
        for px in x0..=x1 {
            let dx = ((px as f32 + 0.5) - cx).abs() - hx;
            let dist = (dx.max(0.0).hypot(dy.max(0.0))) + dx.max(dy).min(0.0) - r;
            if dist <= -0.5 {
                canvas.put_pixel(px as u32, py as u32, color);
            } else if dist < 0.5 {
                let alpha = (0.5 - dist).clamp(0.0, 1.0);
                blend_pixel(canvas, px, py, color, alpha);
            }
        }
    }
}

pub fn fill_rect(canvas: &mut RgbImage, x: i32, y: i32, w: i32, h: i32, color: Rgb<u8>) {
    if w <= 0 || h <= 0 {
        return;
    }
    let (cw, ch) = canvas.dimensions();
    let x0 = x.max(0) as u32;
    let y0 = y.max(0) as u32;
    let x1 = (x + w).min(cw as i32).max(0) as u32;
    let y1 = (y + h).min(ch as i32).max(0) as u32;
    for py in y0..y1 {
        for px in x0..x1 {
            canvas.put_pixel(px, py, color);
        }
    }
}

fn draw_custom_emblem(
    canvas: &mut RgbImage,
    emblem_path: &str,
    target_x: i32,
    center_y: i32,
    max_h: u32,
    max_w: u32,
    invert_for_dark: bool,
) -> Option<u32> {
    let p = Path::new(emblem_path);
    if !p.exists() || max_h < 6 || max_w < 6 {
        return None;
    }
    let img = ImageReader::open(p).ok()?.with_guessed_format().ok()?.decode().ok()?;
    let rgba: RgbaImage = img.to_rgba8();
    let (ew, eh) = rgba.dimensions();
    if ew == 0 || eh == 0 {
        return None;
    }
    let scale = (max_h as f32 / eh as f32).min(max_w as f32 / ew as f32);
    let nw = ((ew as f32 * scale).round() as u32).max(1);
    let nh = ((eh as f32 * scale).round() as u32).max(1);
    let resized = image::imageops::resize(&rgba, nw, nh, FilterType::Lanczos3);

    let y0 = center_y - (nh as i32 / 2);
    for dy in 0..nh {
        for dx in 0..nw {
            let px = resized.get_pixel(dx, dy).0;
            let a = px[3] as f32 / 255.0;
            if a <= 0.01 {
                continue;
            }
            let color = if invert_for_dark {
                Rgb([255 - px[0], 255 - px[1], 255 - px[2]])
            } else {
                Rgb([px[0], px[1], px[2]])
            };
            blend_pixel(canvas, target_x + dx as i32, y0 + dy as i32, color, a);
        }
    }
    Some(nw)
}

fn sanitize_ascii_fallback(raw: &str) -> String {
    raw.trim().to_string()
}

pub fn draw_mono_text(
    canvas: &mut RgbImage,
    text: &str,
    x: f32,
    baseline_y: f32,
    size_px: f32,
    tracking: f32,
    color: Rgb<u8>,
) {
    draw_text(canvas, &fonts().mono, text, x, baseline_y, size_px, tracking, color);
}

pub fn draw_sans_bold_text(
    canvas: &mut RgbImage,
    text: &str,
    x: f32,
    baseline_y: f32,
    size_px: f32,
    tracking: f32,
    color: Rgb<u8>,
) {
    draw_text(canvas, &fonts().sans_bold, text, x, baseline_y, size_px, tracking, color);
}

pub fn measure_mono_text(text: &str, size_px: f32, tracking: f32) -> f32 {
    measure_text(&fonts().mono, text, size_px, tracking)
}

pub fn apply_frame_and_watermark(
    photo: RgbImage,
    border: &BorderConfig,
    wm: &WatermarkConfig,
    meta: &ExportRollMeta,
    frame_index: i64,
) -> RgbImage {
    let (pw, ph) = photo.dimensions();
    if wm.enabled && (wm.style == "sprocket_135" || wm.style == "rebate_120") && ph > pw {
        let rotated_ccw = image::imageops::rotate270(&photo);
        let framed = apply_frame_and_watermark(rotated_ccw, border, wm, meta, frame_index);
        return image::imageops::rotate90(&framed);
    }
    let long_edge = pw.max(ph) as f32;
    let short_edge = pw.min(ph) as f32;
    let aspect = long_edge / short_edge.max(1.0);
    let scale_ref = if aspect > 2.2 {
        (short_edge * 1.8).min(long_edge)
    } else {
        long_edge
    };

    let paper_hex_owned: String;
    let paper_hex = if wm.enabled && (wm.style == "sprocket_135" || wm.style == "rebate_120") {
        if let Some(spec) = wm.rebate_spec.as_ref() {
            paper_hex_owned = spec.rebate_bg_hex.clone();
            paper_hex_owned.as_str()
        } else {
            "#121212"
        }
    } else if wm.enabled && wm.style == "film_rebate" {
        "#121212"
    } else {
        &border.color
    };
    let pal = palette_for_paper(paper_hex);
    let f = fonts();

    let pad_pct = if border.enabled {
        border.padding_pct.clamp(2.0, 20.0) as f32
    } else {
        5.0
    };
    let base_pad = (scale_ref * (pad_pct / 100.0)).round().max(14.0) as u32;

    let (canvas_w, canvas_h, ox, oy) = if wm.enabled {
        match wm.style.as_str() {
            "split_bar" => {
                let side = if border.enabled { (base_pad as f32 * 0.65).round() as u32 } else { 0 };
                let top = side;
                let footer_h = (scale_ref * 0.115).round().max(48.0) as u32;
                (pw + side * 2, ph + top + footer_h, side, top)
            }
            "gallery" => {
                let side = base_pad.max((scale_ref * 0.08).round() as u32);
                let top = side;
                let bottom = (side as f32 * 1.9).round().max(scale_ref * 0.145) as u32;
                (pw + side * 2, ph + top + bottom, side, top)
            }
            "polaroid" => {
                let side = (scale_ref * 0.065).round().max(24.0) as u32;
                let top = side;
                let bottom = (scale_ref * 0.22).round().max(80.0) as u32;
                (pw + side * 2, ph + top + bottom, side, top)
            }
            "film_rebate" => {
                let side = (scale_ref * 0.032).round().max(12.0) as u32;
                let top = (scale_ref * 0.072).round().max(32.0) as u32;
                let bottom = top;
                (pw + side * 2, ph + top + bottom, side, top)
            }
            "sprocket_135" => {
                let mm = (pw as f32) / 36.0;
                let side = (mm * 1.0).round().max(10.0) as u32;
                let band = (mm * 5.5).round().max(48.0) as u32;
                (pw + side * 2, ph + band * 2, side, band)
            }
            "rebate_120" => {
                let side = (short_edge * 0.028).round().max(12.0) as u32;
                let band = (short_edge * 0.068).round().max(32.0) as u32;
                (pw + side * 2, ph + band * 2, side, band)
            }
            "editorial" => {
                let side = base_pad.max((scale_ref * 0.06).round() as u32);
                let top = side;
                let bottom = (scale_ref * 0.14).round().max(56.0) as u32;
                (pw + side * 2, ph + top + bottom, side, top)
            }
            _ => (pw + base_pad * 2, ph + base_pad * 2, base_pad, base_pad),
        }
    } else if border.enabled {
        match border.style.as_str() {
            "polaroid" => (
                pw + base_pad * 2,
                ph + base_pad + (base_pad as f32 * 2.8).round() as u32,
                base_pad,
                base_pad,
            ),
            "ratio_3_4" | "ratio_1_1" | "ratio_4_5" => {
                let target_ratio = match border.style.as_str() {
                    "ratio_3_4" => 3.0f32 / 4.0f32,
                    "ratio_4_5" => 4.0f32 / 5.0f32,
                    _ => 1.0f32,
                };
                let min_w = (pw + base_pad * 2) as f32;
                let min_h = (ph + base_pad * 2) as f32;
                let (cw, ch) = if min_w / min_h > target_ratio {
                    (min_w.round() as u32, (min_w / target_ratio).round() as u32)
                } else {
                    ((min_h * target_ratio).round() as u32, min_h.round() as u32)
                };
                (cw, ch, (cw - pw) / 2, (ch - ph) / 2)
            }
            _ => (pw + base_pad * 2, ph + base_pad * 2, base_pad, base_pad),
        }
    } else {
        return photo;
    };

    let mut canvas = RgbImage::from_pixel(canvas_w, canvas_h, pal.bg);
    for y in 0..ph {
        for x in 0..pw {
            canvas.put_pixel(ox + x, oy + y, *photo.get_pixel(x, y));
        }
    }

    if !wm.enabled {
        return canvas;
    }

    let cam_text = if wm.show_camera {
        sanitize_ascii_fallback(&meta.camera)
    } else {
        String::new()
    };
    let lens_text = if wm.show_lens {
        sanitize_ascii_fallback(&meta.lens)
    } else {
        String::new()
    };
    let film_text = if wm.show_film {
        sanitize_ascii_fallback(&meta.film_stock)
    } else {
        String::new()
    };
    let note_text = sanitize_ascii_fallback(&wm.custom_note);
    let badge_rgb = parse_hex_rgb(&wm.film_badge_hex);

    let footer_top = (oy + ph) as i32;
    let footer_h = (canvas_h as i32 - footer_top).max(24);
    let footer_mid_y = footer_top + footer_h / 2;

    match wm.style.as_str() {
        "split_bar" => {
            let margin_x = (ox as f32).max(scale_ref * 0.04);
            let title_sz = (scale_ref * 0.024).clamp(14.0, 96.0);
            let sub_sz = (scale_ref * 0.0155).clamp(11.0, 64.0);

            let mut left_x = margin_x;
            if let Some(ref ep) = wm.custom_emblem_path {
                if let Some(ew) = draw_custom_emblem(
                    &mut canvas,
                    ep,
                    left_x.round() as i32,
                    footer_mid_y,
                    (footer_h as f32 * 0.48).round() as u32,
                    (scale_ref * 0.14).round() as u32,
                    pal.is_dark && wm.emblem_auto_invert,
                ) {
                    left_x += ew as f32 + title_sz * 0.7;
                }
            }

            let left_main = if !cam_text.is_empty() {
                cam_text.to_uppercase()
            } else if !meta.title.trim().is_empty() {
                meta.title.trim().to_uppercase()
            } else {
                "FLIMINI ARCHIVE".to_string()
            };
            let left_sub = if !lens_text.is_empty() {
                lens_text.clone()
            } else {
                note_text.clone()
            };

            if left_sub.is_empty() {
                draw_text(
                    &mut canvas,
                    &f.sans_bold,
                    &left_main,
                    left_x,
                    footer_mid_y as f32 + title_sz * 0.34,
                    title_sz,
                    title_sz * 0.06,
                    pal.primary,
                );
            } else {
                draw_text(
                    &mut canvas,
                    &f.sans_bold,
                    &left_main,
                    left_x,
                    footer_mid_y as f32 - sub_sz * 0.15,
                    title_sz,
                    title_sz * 0.05,
                    pal.primary,
                );
                draw_text(
                    &mut canvas,
                    &f.mono,
                    &left_sub,
                    left_x,
                    footer_mid_y as f32 + sub_sz * 1.15,
                    sub_sz,
                    sub_sz * 0.03,
                    pal.secondary,
                );
            }

            let right_main = if !film_text.is_empty() {
                film_text.to_uppercase()
            } else {
                "35MM FILM".to_string()
            };
            let right_sub = if !note_text.is_empty() && !lens_text.is_empty() {
                note_text
            } else {
                format!("FRAME {:02}A", frame_index)
            };

            let rw_main = measure_text(&f.sans_bold, &right_main, title_sz * 0.88, title_sz * 0.04);
            let rw_sub = measure_text(&f.mono, &right_sub, sub_sz * 0.92, sub_sz * 0.04);
            let right_edge = canvas_w as f32 - margin_x;

            draw_text(
                &mut canvas,
                &f.sans_bold,
                &right_main,
                right_edge - rw_main,
                footer_mid_y as f32 - sub_sz * 0.15,
                title_sz * 0.88,
                title_sz * 0.04,
                pal.primary,
            );
            draw_text(
                &mut canvas,
                &f.mono,
                &right_sub,
                right_edge - rw_sub,
                footer_mid_y as f32 + sub_sz * 1.12,
                sub_sz * 0.92,
                sub_sz * 0.04,
                pal.muted,
            );

            if wm.show_accent_bar {
                let bar_w = (scale_ref * 0.0045).round().clamp(3.0, 14.0) as i32;
                let bar_h = (title_sz * 1.85).round() as i32;
                let bar_x = (right_edge - rw_main.max(rw_sub) - title_sz * 0.75).round() as i32;
                fill_rect(
                    &mut canvas,
                    bar_x,
                    footer_mid_y - bar_h / 2,
                    bar_w,
                    bar_h,
                    badge_rgb,
                );
            }
        }
        "gallery" => {
            let title_sz = (scale_ref * 0.025).clamp(14.0, 92.0);
            let sub_sz = (scale_ref * 0.0145).clamp(10.0, 56.0);
            let primary_line = if !film_text.is_empty() {
                film_text
            } else {
                meta.title.trim().to_string()
            };
            let secondary_line = [cam_text, lens_text, note_text]
                .into_iter()
                .filter(|s| !s.is_empty())
                .collect::<Vec<_>>()
                .join("  ·  ")
                .to_uppercase();

            let pw_main = measure_text(&f.serif, &primary_line, title_sz, title_sz * 0.04);
            let cx = canvas_w as f32 / 2.0;

            draw_text(
                &mut canvas,
                &f.serif,
                &primary_line,
                cx - pw_main / 2.0,
                footer_mid_y as f32 - sub_sz * 0.1,
                title_sz,
                title_sz * 0.04,
                pal.primary,
            );

            if !secondary_line.is_empty() {
                let pw_sub = measure_text(&f.mono, &secondary_line, sub_sz, sub_sz * 0.14);
                draw_text(
                    &mut canvas,
                    &f.mono,
                    &secondary_line,
                    cx - pw_sub / 2.0,
                    footer_mid_y as f32 + sub_sz * 1.35,
                    sub_sz,
                    sub_sz * 0.14,
                    pal.secondary,
                );
            }

            if wm.show_accent_bar {
                let line_w = (scale_ref * 0.036).round() as i32;
                let line_h = (scale_ref * 0.0028).round().clamp(2.0, 8.0) as i32;
                fill_rect(
                    &mut canvas,
                    (cx - line_w as f32 / 2.0).round() as i32,
                    footer_top + (footer_h as f32 * 0.16).round() as i32,
                    line_w,
                    line_h,
                    badge_rgb,
                );
            }
        }
        "polaroid" => {
            let title_sz = (scale_ref * 0.026).clamp(15.0, 96.0);
            let sub_sz = (scale_ref * 0.015).clamp(10.0, 56.0);
            let cx = canvas_w as f32 / 2.0;

            let line1 = if !note_text.is_empty() {
                note_text
            } else if !film_text.is_empty() {
                film_text.clone()
            } else {
                meta.title.trim().to_string()
            };
            let line2 = [cam_text, if line1 != film_text { film_text } else { String::new() }]
                .into_iter()
                .filter(|s| !s.is_empty())
                .collect::<Vec<_>>()
                .join("  /  ")
                .to_uppercase();

            let w1 = measure_text(&f.serif, &line1, title_sz, title_sz * 0.03);
            draw_text(
                &mut canvas,
                &f.serif,
                &line1,
                cx - w1 / 2.0,
                footer_mid_y as f32 - sub_sz * 0.05,
                title_sz,
                title_sz * 0.03,
                pal.primary,
            );
            if !line2.is_empty() {
                let w2 = measure_text(&f.mono, &line2, sub_sz, sub_sz * 0.1);
                draw_text(
                    &mut canvas,
                    &f.mono,
                    &line2,
                    cx - w2 / 2.0,
                    footer_mid_y as f32 + sub_sz * 1.45,
                    sub_sz,
                    sub_sz * 0.1,
                    pal.muted,
                );
            }
        }
        "film_rebate" => {
            let amber = Rgb([229, 169, 59]);
            let amber_dim = Rgb([176, 132, 54]);
            let code_sz = (scale_ref * 0.021).clamp(12.0, 72.0);
            let top_mid = (oy as f32) * 0.56;
            let bot_mid = (oy + ph) as f32 + ((canvas_h - (oy + ph)) as f32) * 0.58;

            let top_left = format!("{:02}A   {}", frame_index, film_text.to_uppercase());
            draw_text(
                &mut canvas,
                &f.mono,
                &top_left,
                ox as f32 + code_sz * 0.4,
                top_mid + code_sz * 0.3,
                code_sz,
                code_sz * 0.16,
                amber,
            );

            let top_right = format!("▶ {:02}", frame_index);
            let tr_w = measure_text(&f.mono, &top_right, code_sz, code_sz * 0.14);
            draw_text(
                &mut canvas,
                &f.mono,
                &top_right,
                (ox + pw) as f32 - tr_w - code_sz * 0.4,
                top_mid + code_sz * 0.3,
                code_sz,
                code_sz * 0.14,
                amber_dim,
            );

            let bot_left = [cam_text, lens_text]
                .into_iter()
                .filter(|s| !s.is_empty())
                .collect::<Vec<_>>()
                .join(" · ")
                .to_uppercase();
            if !bot_left.is_empty() {
                draw_text(
                    &mut canvas,
                    &f.mono,
                    &bot_left,
                    ox as f32 + code_sz * 0.4,
                    bot_mid + code_sz * 0.25,
                    code_sz * 0.85,
                    code_sz * 0.12,
                    amber_dim,
                );
            }

            let bot_right = if !note_text.is_empty() {
                note_text.to_uppercase()
            } else {
                "FLIMINI DARKROOM".to_string()
            };
            let br_w = measure_text(&f.mono, &bot_right, code_sz * 0.82, code_sz * 0.12);
            draw_text(
                &mut canvas,
                &f.mono,
                &bot_right,
                (ox + pw) as f32 - br_w - code_sz * 0.4,
                bot_mid + code_sz * 0.25,
                code_sz * 0.82,
                code_sz * 0.12,
                amber_dim,
            );
        }
        "sprocket_135" => {
            let bg_rgb = wm
                .rebate_spec
                .as_ref()
                .map(|s| parse_hex_rgb(&s.rebate_bg_hex))
                .unwrap_or(Rgb([18, 16, 14]));
            let text_raw = wm
                .rebate_spec
                .as_ref()
                .map(|s| parse_hex_rgb(&s.text_color_hex))
                .unwrap_or(Rgb([240, 175, 72]));
            let text_opacity = wm
                .rebate_spec
                .as_ref()
                .map(|s| s.text_opacity)
                .unwrap_or(0.95);
            let text_rgb = blend_rgb(text_raw, bg_rgb, text_opacity);
            let text_dim = blend_rgb(text_raw, bg_rgb, text_opacity * 0.78);
            let hole_bg = Rgb([238, 236, 230]);
            let band_h = oy as f32;
            let mm = (pw as f32) / 36.0;
            let hole_w = (mm * 1.98).max(7.0);
            let hole_h = (mm * 2.80).max(10.0);
            let hole_r = (mm * 0.50).max(2.0);
            let adj_pitch = (canvas_w as f32) / 8.0;
            let start_x = -hole_w * 0.5;
            let edge_px = (mm * 1.15).max(band_h * 0.16);
            let top_hole_y = edge_px;
            let bot_hole_y = (canvas_h as f32) - edge_px - hole_h;

            if let Some(spec) = wm.rebate_spec.as_ref() {
                let line_h = (mm * 0.22).round().max(2.0) as i32;
                let dash_w = (mm * 1.4).round().max(6.0) as i32;
                let gap_w = (mm * 1.0).round().max(4.0) as i32;
                if spec.stripe_preset == "fuji_superia_400" {
                    let red = Rgb([201, 59, 48]);
                    let green = Rgb([52, 168, 83]);
                    let top_y = (edge_px * 0.22).round() as i32;
                    fill_rect(&mut canvas, 0, top_y, canvas_w as i32, line_h, red);
                    draw_dashed_hline(
                        &mut canvas,
                        0,
                        canvas_w as i32,
                        top_y + line_h + 1,
                        line_h,
                        dash_w,
                        gap_w,
                        green,
                    );
                    let bot_y = (canvas_h as f32 - edge_px * 0.65).round() as i32;
                    fill_rect(&mut canvas, 0, bot_y, canvas_w as i32, line_h, red);
                    draw_dashed_hline(
                        &mut canvas,
                        0,
                        canvas_w as i32,
                        bot_y + line_h + 1,
                        line_h,
                        dash_w,
                        gap_w,
                        green,
                    );
                } else if spec.stripe_preset == "fuji_c200" {
                    let green = Rgb([52, 168, 83]);
                    let red = Rgb([217, 69, 58]);
                    let bot_y = (canvas_h as f32 - edge_px * 0.85).round() as i32;
                    fill_rect(&mut canvas, 0, bot_y, canvas_w as i32, line_h, green);
                    draw_dashed_hline(
                        &mut canvas,
                        0,
                        canvas_w as i32,
                        bot_y + line_h + 1,
                        line_h,
                        dash_w,
                        gap_w,
                        red,
                    );
                    draw_dashed_hline(
                        &mut canvas,
                        0,
                        canvas_w as i32,
                        bot_y + (line_h + 1) * 2,
                        line_h,
                        dash_w,
                        gap_w,
                        red,
                    );
                }
            }

            for i in 0..=8usize {
                let hx = start_x + i as f32 * adj_pitch;
                fill_rounded_rect_aa(&mut canvas, hx, top_hole_y, hole_w, hole_h, hole_r, hole_bg);
                fill_rounded_rect_aa(&mut canvas, hx, bot_hole_y, hole_w, hole_h, hole_r, hole_bg);
            }

            let inner_track = (band_h - edge_px - hole_h).max(10.0);
            let code_sz = (inner_track * 0.66).clamp(11.0, 50.0);
            let top_text_y = top_hole_y + hole_h + inner_track * 0.72;
            let bot_text_y = (oy + ph) as f32 + inner_track * 0.72;

            let is_blank = wm
                .rebate_spec
                .as_ref()
                .map(|s| s.blank_rebate)
                .unwrap_or(false);

            if !is_blank {
                let (top_left, top_right, bot_left, bot_right) =
                    if let Some(spec) = wm.rebate_spec.as_ref() {
                        let (primary, secondary) = format_rebate_frame_labels(spec, frame_index);
                        (
                            spec.top_text.clone(),
                            spec.emulsion_code.clone(),
                            primary,
                            secondary,
                        )
                    } else {
                        (
                            film_text.to_uppercase(),
                            String::new(),
                            format!("{}", frame_index),
                            format!("{}A", frame_index),
                        )
                    };

                if !top_left.is_empty() {
                    draw_text(
                        &mut canvas,
                        &f.mono,
                        &top_left,
                        ox as f32 + code_sz * 0.3,
                        top_text_y,
                        code_sz,
                        code_sz * 0.14,
                        text_rgb,
                    );
                }
                if !top_right.is_empty() {
                    let tr_w = measure_text(&f.mono, &top_right, code_sz, code_sz * 0.13);
                    draw_text(
                        &mut canvas,
                        &f.mono,
                        &top_right,
                        (ox + pw) as f32 - tr_w - code_sz * 0.3,
                        top_text_y,
                        code_sz,
                        code_sz * 0.13,
                        text_dim,
                    );
                }
                if !bot_left.is_empty() {
                    draw_text(
                        &mut canvas,
                        &f.mono,
                        &bot_left,
                        ox as f32 + code_sz * 0.3,
                        bot_text_y,
                        code_sz * 0.9,
                        code_sz * 0.13,
                        text_rgb,
                    );
                }
                if !bot_right.is_empty() {
                    let br_w = measure_text(&f.mono, &bot_right, code_sz * 0.9, code_sz * 0.13);
                    draw_text(
                        &mut canvas,
                        &f.mono,
                        &bot_right,
                        (ox + pw) as f32 - br_w - code_sz * 0.3,
                        bot_text_y,
                        code_sz * 0.9,
                        code_sz * 0.13,
                        text_rgb,
                    );
                }
            }

            if let Some(spec) = wm.rebate_spec.as_ref() {
                if (spec.has_dx_barcode || spec.has_keykode_bar) && spec.stripe_preset == "none" {
                    let bar_h = (edge_px * 0.42).round().max(2.0) as i32;
                    let bar_y = (bot_hole_y + hole_h + (edge_px - bar_h as f32) * 0.5).round() as i32;
                    let dx_col = blend_rgb(text_raw, bg_rgb, text_opacity * 0.72);
                    draw_dx_barcode_strip(&mut canvas, ox as i32, pw as i32, bar_y, bar_h, dx_col);
                }
            }
        }
        "rebate_120" => {
            let bg_rgb = wm
                .rebate_spec
                .as_ref()
                .map(|s| parse_hex_rgb(&s.rebate_bg_hex))
                .unwrap_or(Rgb([18, 16, 14]));
            let text_raw = wm
                .rebate_spec
                .as_ref()
                .map(|s| parse_hex_rgb(&s.text_color_hex))
                .unwrap_or(Rgb([240, 175, 72]));
            let text_opacity = wm
                .rebate_spec
                .as_ref()
                .map(|s| s.text_opacity)
                .unwrap_or(0.95);
            let text_rgb = blend_rgb(text_raw, bg_rgb, text_opacity);
            let text_dim = blend_rgb(text_raw, bg_rgb, text_opacity * 0.8);
            let band_h = oy as f32;
            let code_sz = (band_h * 0.34).clamp(11.0, 52.0);
            let top_text_y = band_h * 0.62;
            let bot_text_y = (oy + ph) as f32 + band_h * 0.62;

            let is_blank = wm
                .rebate_spec
                .as_ref()
                .map(|s| s.blank_rebate)
                .unwrap_or(false);

            if !is_blank {
                let (top_left, top_right, bot_left, bot_right) =
                    if let Some(spec) = wm.rebate_spec.as_ref() {
                        let (primary, secondary) = format_rebate_frame_labels(spec, frame_index);
                        (
                            spec.top_text.clone(),
                            secondary.clone(),
                            primary,
                            secondary,
                        )
                    } else {
                        (
                            film_text.to_uppercase(),
                            String::new(),
                            format!("{}", frame_index),
                            String::new(),
                        )
                    };

                if !top_left.is_empty() {
                    draw_text(
                        &mut canvas,
                        &f.mono,
                        &top_left,
                        ox as f32 + code_sz * 0.35,
                        top_text_y,
                        code_sz,
                        code_sz * 0.15,
                        text_rgb,
                    );
                }
                if !top_right.is_empty() {
                    let tr_w = measure_text(&f.mono, &top_right, code_sz * 0.92, code_sz * 0.14);
                    draw_text(
                        &mut canvas,
                        &f.mono,
                        &top_right,
                        (ox + pw) as f32 - tr_w - code_sz * 0.35,
                        top_text_y,
                        code_sz * 0.92,
                        code_sz * 0.14,
                        text_dim,
                    );
                }
                if !bot_left.is_empty() {
                    draw_text(
                        &mut canvas,
                        &f.mono,
                        &bot_left,
                        ox as f32 + code_sz * 0.35,
                        bot_text_y,
                        code_sz * 0.92,
                        code_sz * 0.16,
                        text_rgb,
                    );
                }
                if !bot_right.is_empty() {
                    let br_w = measure_text(&f.mono, &bot_right, code_sz * 0.9, code_sz * 0.14);
                    draw_text(
                        &mut canvas,
                        &f.mono,
                        &bot_right,
                        (ox + pw) as f32 - br_w - code_sz * 0.35,
                        bot_text_y,
                        code_sz * 0.9,
                        code_sz * 0.14,
                        text_dim,
                    );
                }
            }
        }
        "editorial" => {
            let title_sz = (scale_ref * 0.022).clamp(13.0, 80.0);
            let sub_sz = (scale_ref * 0.014).clamp(10.0, 52.0);
            let left_x = ox as f32;
            let rule_y = footer_top + (footer_h as f32 * 0.22).round() as i32;
            let rule_h = (scale_ref * 0.0018).round().clamp(1.0, 4.0) as i32;
            fill_rect(&mut canvas, ox as i32, rule_y, pw as i32, rule_h, pal.muted);

            let text_y1 = rule_y as f32 + title_sz * 1.45;
            let text_y2 = text_y1 + sub_sz * 1.45;

            let title_line = if !note_text.is_empty() {
                note_text
            } else {
                meta.title.trim().to_string()
            };
            let meta_line = [cam_text, lens_text]
                .into_iter()
                .filter(|s| !s.is_empty())
                .collect::<Vec<_>>()
                .join("  ·  ");

            draw_text(
                &mut canvas,
                &f.sans_bold,
                &title_line,
                left_x,
                text_y1,
                title_sz,
                title_sz * 0.03,
                pal.primary,
            );
            if !meta_line.is_empty() {
                draw_text(
                    &mut canvas,
                    &f.sans_reg,
                    &meta_line,
                    left_x,
                    text_y2,
                    sub_sz,
                    sub_sz * 0.04,
                    pal.secondary,
                );
            }

            if !film_text.is_empty() {
                let tag = film_text.to_uppercase();
                let tw = measure_text(&f.mono, &tag, sub_sz, sub_sz * 0.08);
                let rx = (ox + pw) as f32 - tw;
                draw_text(
                    &mut canvas,
                    &f.mono,
                    &tag,
                    rx,
                    text_y1,
                    sub_sz,
                    sub_sz * 0.08,
                    pal.primary,
                );
                if wm.show_accent_bar {
                    let dot = (sub_sz * 0.55).round().clamp(4.0, 18.0) as i32;
                    fill_rect(
                        &mut canvas,
                        (rx - dot as f32 * 2.0).round() as i32,
                        (text_y1 - dot as f32 * 1.15).round() as i32,
                        dot,
                        dot,
                        badge_rgb,
                    );
                }
            }
        }
        _ => {}
    }

    canvas
}

pub fn measure_styled_text(family: &str, text: &str, size_px: f32, tracking: f32) -> f32 {
    let f = fonts();
    let font = match family {
        "serif" => &f.serif,
        "mono" => &f.mono,
        "sans_bold" => &f.sans_bold,
        _ => &f.sans_reg,
    };
    measure_text(font, text, size_px, tracking)
}

#[allow(clippy::too_many_arguments)]
pub fn draw_styled_text(
    canvas: &mut RgbImage,
    family: &str,
    text: &str,
    x: f32,
    baseline_y: f32,
    size_px: f32,
    tracking: f32,
    color: Rgb<u8>,
) {
    let f = fonts();
    let font = match family {
        "serif" => &f.serif,
        "mono" => &f.mono,
        "sans_bold" => &f.sans_bold,
        _ => &f.sans_reg,
    };
    draw_text(canvas, font, text, x, baseline_y, size_px, tracking, color);
}
