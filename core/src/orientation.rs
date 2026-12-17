use image::imageops::FilterType;
use image::ImageReader;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;
use tauri::{AppHandle, Manager};
use tract_onnx::prelude::*;
use tract_onnx::tract_hir::infer::Factoid;

type RunnableModel =
    SimplePlan<TypedFact, Box<dyn TypedOp>, Graph<TypedFact, Box<dyn TypedOp>>>;

pub struct OrientationEngine {
    model: RunnableModel,
    input_h: usize,
    input_w: usize,
}

static ENGINE_CACHE: OnceLock<OrientationEngine> = OnceLock::new();

const MODEL_FILENAME: &str = "orientation_model_v2_0.9882.onnx";

pub fn find_model_path(app: &AppHandle) -> Option<PathBuf> {
    let mut candidates: Vec<PathBuf> = Vec::new();
    if let Ok(res_dir) = app.path().resource_dir() {
        candidates.push(res_dir.join("models").join(MODEL_FILENAME));
        candidates.push(res_dir.join(MODEL_FILENAME));
    }
    if let Ok(data_dir) = app.path().app_data_dir() {
        candidates.push(data_dir.join("models").join(MODEL_FILENAME));
    }
    if let Ok(cwd) = std::env::current_dir() {
        candidates.push(cwd.join("ai").join("models").join(MODEL_FILENAME));
        candidates.push(cwd.join("..").join("ai").join("models").join(MODEL_FILENAME));
    }
    candidates.push(PathBuf::from(r"D:\Flimini\ai\models").join(MODEL_FILENAME));

    candidates.into_iter().find(|p| p.exists())
}

fn load_engine(model_path: &Path) -> Result<OrientationEngine, String> {
    let parsed = tract_onnx::onnx()
        .model_for_path(model_path)
        .map_err(|e| format!("加载 ONNX 模型失败: {e}"))?;

    let (input_h, input_w) = parsed
        .input_fact(0)
        .ok()
        .and_then(|fact| {
            let dims: Vec<Option<i64>> = fact
                .shape
                .dims()
                .map(|d| d.concretize().and_then(|t| t.to_i64().ok()))
                .collect();
            if dims.len() == 4 {
                let h = dims[2].unwrap_or(384).max(64) as usize;
                let w = dims[3].unwrap_or(384).max(64) as usize;
                Some((h, w))
            } else {
                None
            }
        })
        .unwrap_or((384, 384));

    let typed = parsed
        .with_input_fact(
            0,
            InferenceFact::dt_shape(f32::datum_type(), tvec!(1, 3, input_h, input_w)),
        )
        .map_err(|e| format!("配置模型输入张量失败: {e}"))?
        .into_optimized()
        .map_err(|e| format!("优化 ONNX 计算图失败: {e}"))?
        .into_runnable()
        .map_err(|e| format!("编译 ONNX 推理图失败: {e}"))?;

    Ok(OrientationEngine {
        model: typed,
        input_h,
        input_w,
    })
}

pub fn get_or_init_engine(app: &AppHandle) -> Result<&'static OrientationEngine, String> {
    if let Some(engine) = ENGINE_CACHE.get() {
        return Ok(engine);
    }
    let model_path = find_model_path(app).ok_or_else(|| {
        format!("未找到本地方向识别模型 {MODEL_FILENAME}，请确认已放置于 ai/models/")
    })?;
    let engine = load_engine(&model_path)?;
    let _ = ENGINE_CACHE.set(engine);
    ENGINE_CACHE
        .get()
        .ok_or_else(|| "模型初始化失败".to_string())
}

pub fn predict_correction_with_engine(
    engine: &OrientationEngine,
    image_path: &Path,
) -> Result<(i64, f32), String> {
    let img = ImageReader::open(image_path)
        .map_err(|e| format!("打开图像失败: {e}"))?
        .with_guessed_format()
        .map_err(|e| format!("识别格式失败: {e}"))?
        .decode()
        .map_err(|e| format!("解码失败: {e}"))?;

    let resized = img
        .resize_exact(
            engine.input_w as u32,
            engine.input_h as u32,
            FilterType::Triangle,
        )
        .to_rgb8();

    let h = engine.input_h;
    let w = engine.input_w;
    let mean = [0.485f32, 0.456f32, 0.406f32];
    let std = [0.229f32, 0.224f32, 0.225f32];

    let mut data = vec![0.0f32; 3 * h * w];
    let hw = h * w;
    for y in 0..h {
        for x in 0..w {
            let px = resized.get_pixel(x as u32, y as u32).0;
            let idx = y * w + x;
            data[idx] = (px[0] as f32 / 255.0 - mean[0]) / std[0];
            data[hw + idx] = (px[1] as f32 / 255.0 - mean[1]) / std[1];
            data[2 * hw + idx] = (px[2] as f32 / 255.0 - mean[2]) / std[2];
        }
    }

    let tensor: Tensor = tract_ndarray::Array4::from_shape_vec((1, 3, h, w), data)
        .map_err(|e| format!("构建输入张量失败: {e}"))?
        .into();

    let outputs = engine
        .model
        .run(tvec!(tensor.into()))
        .map_err(|e| format!("方向推理失败: {e}"))?;

    let logits = outputs[0]
        .to_array_view::<f32>()
        .map_err(|e| format!("读取推理输出失败: {e}"))?;

    let vals: Vec<f32> = logits.iter().copied().take(4).collect();
    if vals.len() < 4 {
        return Err("模型输出维度异常".to_string());
    }

    let max_logit = vals.iter().copied().fold(f32::NEG_INFINITY, f32::max);
    let exps: Vec<f32> = vals.iter().map(|v| (v - max_logit).exp()).collect();
    let sum_exp: f32 = exps.iter().sum();
    let probs: Vec<f32> = exps.iter().map(|e| e / sum_exp.max(1e-6)).collect();

    let (best_idx, best_prob) = probs
        .iter()
        .copied()
        .enumerate()
        .max_by(|a, b| a.1.partial_cmp(&b.1).unwrap_or(std::cmp::Ordering::Equal))
        .unwrap_or((0, 0.0));

    let correction_cw = match best_idx {
        1 => 90,
        2 => 180,
        3 => 270,
        _ => 0,
    };

    Ok((correction_cw, best_prob))
}
