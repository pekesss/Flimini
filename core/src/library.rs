use chrono::Local;
use std::collections::BTreeSet;
use std::fs;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

pub struct ScannedFile {
    pub path: String,
    pub name: String,
    pub ext: String,
    pub size: u64,
}

pub fn is_supported_ext(ext: &str) -> bool {
    matches!(ext, "JPG" | "JPEG" | "BMP" | "TIF" | "TIFF" | "PNG")
}

pub fn normalize_ext(ext: &str) -> String {
    match ext {
        "JPEG" => "JPG".to_string(),
        "TIF" => "TIFF".to_string(),
        other => other.to_string(),
    }
}

pub fn scan_folder_readonly(folder_path: &Path) -> Result<Vec<ScannedFile>, String> {
    if !folder_path.exists() || !folder_path.is_dir() {
        return Err("所选路径不存在或不是文件夹".to_string());
    }
    let mut files = Vec::new();
    let entries = fs::read_dir(folder_path).map_err(|e| format!("读取文件夹失败: {e}"))?;
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let ext_raw = match path.extension().and_then(|s| s.to_str()) {
            Some(e) => e.to_ascii_uppercase(),
            None => continue,
        };
        if !is_supported_ext(&ext_raw) {
            continue;
        }
        let name = match path.file_name().and_then(|s| s.to_str()) {
            Some(n) => n.to_string(),
            None => continue,
        };
        let size = entry.metadata().map(|m| m.len()).unwrap_or(0);
        files.push(ScannedFile {
            path: path.to_string_lossy().to_string(),
            name,
            ext: normalize_ext(&ext_raw),
            size,
        });
    }
    files.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    Ok(files)
}

pub fn discover_roll_folders(input_paths: &[String]) -> Result<Vec<PathBuf>, String> {
    let mut result = Vec::new();
    let mut seen = BTreeSet::new();

    for raw in input_paths {
        let p = PathBuf::from(raw);
        if !p.exists() || !p.is_dir() {
            continue;
        }
        let direct = scan_folder_readonly(&p)?;
        if !direct.is_empty() {
            let key = p.to_string_lossy().to_lowercase();
            if seen.insert(key) {
                result.push(p);
            }
            continue;
        }

        if let Ok(entries) = fs::read_dir(&p) {
            let mut children: Vec<PathBuf> = entries
                .flatten()
                .map(|e| e.path())
                .filter(|c| c.is_dir())
                .collect();
            children.sort_by(|a, b| {
                a.file_name()
                    .and_then(|s| s.to_str())
                    .unwrap_or("")
                    .to_lowercase()
                    .cmp(
                        &b.file_name()
                            .and_then(|s| s.to_str())
                            .unwrap_or("")
                            .to_lowercase(),
                    )
            });
            for child in children {
                if let Ok(child_files) = scan_folder_readonly(&child) {
                    if !child_files.is_empty() {
                        let key = child.to_string_lossy().to_lowercase();
                        if seen.insert(key) {
                            result.push(child);
                        }
                    }
                }
            }
        }
    }

    Ok(result)
}

pub fn suggest_default_library_root(app: &AppHandle) -> String {
    #[cfg(target_os = "windows")]
    {
        let d_drive = Path::new("D:\\");
        if d_drive.exists() {
            return "D:\\FliminiLibrary".to_string();
        }
    }
    if let Ok(pic) = app.path().picture_dir() {
        return pic.join("FliminiLibrary").to_string_lossy().to_string();
    }
    if let Ok(home) = app.path().home_dir() {
        return home.join("FliminiLibrary").to_string_lossy().to_string();
    }
    "FliminiLibrary".to_string()
}

pub fn verify_writable_dir(dir: &Path) -> Result<(), String> {
    fs::create_dir_all(dir).map_err(|e| format!("无法创建胶片总库目录: {e}"))?;
    let probe = dir.join(".flimini_write_probe");
    fs::write(&probe, b"ok").map_err(|e| format!("所选目录无写入权限: {e}"))?;
    let _ = fs::remove_file(&probe);
    Ok(())
}

pub fn is_inside_dir(child: &Path, parent: &Path) -> bool {
    let c = fs::canonicalize(child).unwrap_or_else(|_| child.to_path_buf());
    let p = fs::canonicalize(parent).unwrap_or_else(|_| parent.to_path_buf());
    c.starts_with(&p)
}

fn sanitize_folder_name(raw: &str) -> String {
    let cleaned: String = raw
        .trim()
        .chars()
        .map(|c| {
            if matches!(c, '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*') {
                '_'
            } else {
                c
            }
        })
        .collect();
    let trimmed = cleaned.trim_matches(|c| c == ' ' || c == '.');
    if trimmed.is_empty() {
        "Roll".to_string()
    } else {
        trimmed.to_string()
    }
}

pub fn allocate_unique_roll_dir(library_root: &Path, title: &str) -> PathBuf {
    let prefix = Local::now().format("%Y-%m").to_string();
    let base_name = format!("{}_{}", prefix, sanitize_folder_name(title));
    let first = library_root.join(&base_name);
    if !first.exists() {
        return first;
    }
    for idx in 2..1000 {
        let candidate = library_root.join(format!("{base_name}_{idx}"));
        if !candidate.exists() {
            return candidate;
        }
    }
    library_root.join(format!("{}_{}", base_name, Local::now().timestamp()))
}

pub fn transfer_roll_files_safely(
    src_dir: &Path,
    dst_dir: &Path,
    files: &[ScannedFile],
    delete_source_after_verify: bool,
) -> Result<Vec<ScannedFile>, String> {
    fs::create_dir_all(dst_dir).map_err(|e| format!("创建目标胶卷目录失败: {e}"))?;
    let mut transferred = Vec::with_capacity(files.len());

    for file in files {
        let src_path = Path::new(&file.path);
        let dst_path = dst_dir.join(&file.name);
        if let Err(e) = fs::copy(src_path, &dst_path) {
            let _ = fs::remove_dir_all(dst_dir);
            return Err(format!("复制 {} 失败（原片未动）: {e}", file.name));
        }
        let dst_size = match fs::metadata(&dst_path) {
            Ok(m) => m.len(),
            Err(e) => {
                let _ = fs::remove_dir_all(dst_dir);
                return Err(format!("校验 {} 失败（原片未动）: {e}", file.name));
            }
        };
        if dst_size != file.size {
            let _ = fs::remove_dir_all(dst_dir);
            return Err(format!(
                "{} 字节校验不一致（源 {} / 目标 {}），已中止并保护原片",
                file.name, file.size, dst_size
            ));
        }
        transferred.push(ScannedFile {
            path: dst_path.to_string_lossy().to_string(),
            name: file.name.clone(),
            ext: file.ext.clone(),
            size: dst_size,
        });
    }

    if delete_source_after_verify {
        for file in files {
            let _ = fs::remove_file(&file.path);
        }
        if let Ok(mut entries) = fs::read_dir(src_dir) {
            if entries.next().is_none() {
                let _ = fs::remove_dir(src_dir);
            }
        }
    }

    Ok(transferred)
}
