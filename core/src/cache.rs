use fast_image_resize::images::Image;
use fast_image_resize::{FilterType, PixelType, ResizeAlg, ResizeOptions, Resizer};
use image::codecs::jpeg::JpegEncoder;
use image::{DynamicImage, GenericImageView, ImageReader};
use rayon::prelude::*;
use std::fs::{self, File};
use std::io::BufWriter;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};

#[derive(Clone, Copy)]
pub enum CacheTier {
    Thumb,
    Preview,
}

impl CacheTier {
    pub fn max_edge(self) -> u32 {
        match self {
            CacheTier::Thumb => 360,
            CacheTier::Preview => 2048,
        }
    }

    pub fn quality(self) -> u8 {
        match self {
            CacheTier::Thumb => 80,
            CacheTier::Preview => 88,
        }
    }

    pub fn folder_name(self) -> &'static str {
        match self {
            CacheTier::Thumb => "thumb",
            CacheTier::Preview => "preview",
        }
    }

    fn filter(self) -> FilterType {
        match self {
            CacheTier::Thumb => FilterType::Box,
            CacheTier::Preview => FilterType::Bilinear,
        }
    }
}

static BG_CACHE_POOL: OnceLock<rayon::ThreadPool> = OnceLock::new();
static FOREGROUND_BUSY: AtomicUsize = AtomicUsize::new(0);

pub struct ForegroundDecodeGuard;

impl ForegroundDecodeGuard {
    pub fn acquire() -> Self {
        FOREGROUND_BUSY.fetch_add(1, Ordering::SeqCst);
        Self
    }
}

impl Drop for ForegroundDecodeGuard {
    fn drop(&mut self) {
        FOREGROUND_BUSY.fetch_sub(1, Ordering::SeqCst);
    }
}

fn bg_pool() -> &'static rayon::ThreadPool {
    BG_CACHE_POOL.get_or_init(|| {
        rayon::ThreadPoolBuilder::new()
            .num_threads(2)
            .stack_size(8 * 1024 * 1024)
            .thread_name(|i| format!("flimini-cache-{i}"))
            .build()
            .expect("build background cache pool")
    })
}

pub fn cached_file_path(cache_root: &Path, photo_id: &str, tier: CacheTier) -> PathBuf {
    cache_root
        .join(tier.folder_name())
        .join(format!("{photo_id}.jpg"))
}

const MAX_DECODE_ALLOC_BYTES: u64 = 2 * 1024 * 1024 * 1024;

pub(crate) fn decode_readonly(src_path: &Path) -> Result<DynamicImage, String> {
    let mut reader = ImageReader::open(src_path)
        .map_err(|e| format!("打开原片失败: {e}"))?
        .with_guessed_format()
        .map_err(|e| format!("识别图像格式失败: {e}"))?;
    let mut limits = image::Limits::default();
    limits.max_alloc = Some(MAX_DECODE_ALLOC_BYTES);
    reader.limits(limits);
    reader.decode().map_err(|e| match &e {
        image::ImageError::Limits(_) => {
            "图像像素过大，超出 2 GiB 安全解码内存上限，无法生成预览".to_string()
        }
        _ => format!("解码原片失败: {e}"),
    })
}

fn resize_rgb_raw_simd(
    src_w: u32,
    src_h: u32,
    raw_rgb: Vec<u8>,
    max_edge: u32,
    filter: FilterType,
) -> Result<(u32, u32, Vec<u8>), String> {
    if src_w == 0 || src_h == 0 {
        return Err("无效图像尺寸".to_string());
    }
    let long_edge = src_w.max(src_h);
    if long_edge <= max_edge {
        return Ok((src_w, src_h, raw_rgb));
    }

    let scale = max_edge as f64 / long_edge as f64;
    let dst_w = ((src_w as f64 * scale).round() as u32).max(1);
    let dst_h = ((src_h as f64 * scale).round() as u32).max(1);

    let src_image = Image::from_vec_u8(src_w, src_h, raw_rgb, PixelType::U8x3)
        .map_err(|e| format!("构建源缓冲失败: {e}"))?;
    let mut dst_image = Image::new(dst_w, dst_h, PixelType::U8x3);
    let mut resizer = Resizer::new();
    let options = ResizeOptions::new().resize_alg(ResizeAlg::Convolution(filter));
    resizer
        .resize(&src_image, &mut dst_image, &options)
        .map_err(|e| format!("缩放图像失败: {e}"))?;

    Ok((dst_w, dst_h, dst_image.into_vec()))
}

fn write_jpeg_atomic(
    dst_path: &Path,
    width: u32,
    height: u32,
    rgb: &[u8],
    quality: u8,
) -> Result<(), String> {
    if let Some(parent) = dst_path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("创建缓存目录失败: {e}"))?;
    }
    let tmp_path = dst_path.with_extension(format!("jpg.{}.tmp", std::process::id()));
    {
        let file = File::create(&tmp_path).map_err(|e| format!("写入缓存文件失败: {e}"))?;
        let mut writer = BufWriter::new(file);
        let mut encoder = JpegEncoder::new_with_quality(&mut writer, quality);
        encoder
            .encode(rgb, width, height, image::ExtendedColorType::Rgb8)
            .map_err(|e| format!("JPEG 编码失败: {e}"))?;
    }
    if fs::rename(&tmp_path, dst_path).is_err() {
        let _ = fs::remove_file(&tmp_path);
    }
    Ok(())
}

pub fn ensure_cached(
    cache_root: &Path,
    photo_id: &str,
    src_path: &Path,
    tier: CacheTier,
) -> Result<PathBuf, String> {
    let dst = cached_file_path(cache_root, photo_id, tier);
    if dst.exists() {
        return Ok(dst);
    }
    let img = decode_readonly(src_path)?;
    let (src_w, src_h) = img.dimensions();
    let raw_rgb = img.into_rgb8().into_raw();
    let (w, h, bytes) = resize_rgb_raw_simd(src_w, src_h, raw_rgb, tier.max_edge(), tier.filter())?;
    write_jpeg_atomic(&dst, w, h, &bytes, tier.quality())?;
    Ok(dst)
}

pub fn ensure_preview_with_thumb(
    cache_root: &Path,
    photo_id: &str,
    src_path: &Path,
) -> Result<PathBuf, String> {
    let preview_dst = cached_file_path(cache_root, photo_id, CacheTier::Preview);
    if preview_dst.exists() {
        return Ok(preview_dst);
    }
    let _guard = ForegroundDecodeGuard::acquire();
    let img = decode_readonly(src_path)?;
    let (src_w, src_h) = img.dimensions();
    let raw_rgb = img.into_rgb8().into_raw();
    let (pw, ph, pbytes) = resize_rgb_raw_simd(
        src_w,
        src_h,
        raw_rgb,
        CacheTier::Preview.max_edge(),
        CacheTier::Preview.filter(),
    )?;
    write_jpeg_atomic(&preview_dst, pw, ph, &pbytes, CacheTier::Preview.quality())?;

    let thumb_dst = cached_file_path(cache_root, photo_id, CacheTier::Thumb);
    if !thumb_dst.exists() {
        if let Ok((tw, th, tbytes)) = resize_rgb_raw_simd(
            pw,
            ph,
            pbytes,
            CacheTier::Thumb.max_edge(),
            CacheTier::Thumb.filter(),
        ) {
            let _ = write_jpeg_atomic(&thumb_dst, tw, th, &tbytes, CacheTier::Thumb.quality());
        }
    }
    Ok(preview_dst)
}

pub fn warm_batch_parallel<F>(
    cache_root: PathBuf,
    items: Vec<(String, PathBuf)>,
    on_progress: F,
) where
    F: Fn(usize, usize) + Send + Sync,
{
    let total = items.len();
    if total == 0 {
        return;
    }
    let done = Arc::new(AtomicUsize::new(0));
    let last_emit = Arc::new(Mutex::new(Instant::now() - Duration::from_secs(1)));

    bg_pool().install(|| {
        items.par_iter().for_each(|(photo_id, src_path)| {
            let mut waited = 0u32;
            while FOREGROUND_BUSY.load(Ordering::Relaxed) > 0 && waited < 20 {
                std::thread::sleep(Duration::from_millis(25));
                waited += 1;
            }

            let _ = ensure_cached(&cache_root, photo_id, src_path, CacheTier::Thumb);
            let current = done.fetch_add(1, Ordering::SeqCst) + 1;
            let should_emit = if current <= 3 || current == total {
                true
            } else if let Ok(mut guard) = last_emit.lock() {
                if guard.elapsed() >= Duration::from_millis(180) {
                    *guard = Instant::now();
                    true
                } else {
                    false
                }
            } else {
                false
            };
            if should_emit {
                on_progress(current, total);
            }
        });
    });
}
