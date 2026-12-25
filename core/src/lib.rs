mod cache;
mod export;
mod library;
mod negative;
mod orientation;
mod watermark;

use base64::Engine as _;
use cache::{
    cached_file_path, ensure_cached, ensure_preview_with_thumb, warm_batch_parallel, CacheTier,
};
use chrono::Utc;
use export::{
    analyze_auto_enhance, ensure_rendered_thumb, render_contact_sheet, render_paper_layout,
    AutoEnhanceResult,
    run_export_batch, BorderConfig, ColorGradePatch, ContactSheetOptions, ExportOptions,
    ExportPhotoJob, ExportRollMeta, PaperLayoutOptions, PaperPhotoSlot, PaperTextItem,
};
use watermark::WatermarkConfig;
use library::{
    allocate_unique_roll_dir, discover_roll_folders, is_inside_dir, scan_folder_readonly,
    suggest_default_library_root, transfer_roll_files_safely, verify_writable_dir,
};
use rayon::prelude::*;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeSet, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::thread;
use tauri::{AppHandle, Emitter, Manager, State};
use uuid::Uuid;

struct AppDb {
    conn: Mutex<Connection>,
    path: PathBuf,
    cache_dir: PathBuf,
}

fn resolve_display_thumb(cache_dir: &Path, photo_id: &str, edit_json: &str) -> Option<String> {
    let raw_thumb = cached_file_path(cache_dir, photo_id, CacheTier::Thumb);
    if !raw_thumb.exists() {
        return None;
    }
    if let Some(rendered) = ensure_rendered_thumb(cache_dir, photo_id, &raw_thumb, edit_json) {
        return Some(rendered.to_string_lossy().to_string());
    }
    Some(raw_thumb.to_string_lossy().to_string())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct CoreStatus {
    app_name: String,
    version: String,
    sqlite_wal: bool,
    db_path: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct LibraryConfig {
    library_root: Option<String>,
    suggested_default: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SetLibraryResult {
    library_root: String,
    discovered_unindexed: Vec<FolderInspectResult>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct RollSummary {
    id: String,
    title: String,
    film_stock: String,
    camera: String,
    lens: String,
    lab_name: String,
    scan_format: String,
    scene_notes: String,
    status: String,
    folder_path: Option<String>,
    total_photos: i64,
    picked_count: i64,
    rejected_count: i64,
    formats: Vec<String>,
    cover_thumbs: Vec<String>,
    created_at: String,
    updated_at: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct PhotoItem {
    id: String,
    roll_id: String,
    file_path: String,
    file_name: String,
    file_ext: String,
    file_size: i64,
    frame_index: i64,
    pick_status: String,
    rating: i64,
    rotation: i64,
    edit_json: String,
    thumb_path: Option<String>,
    preview_path: Option<String>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct RollCacheProgress {
    roll_id: String,
    done: usize,
    total: usize,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct CreateRollInput {
    title: String,
    film_stock: String,
    camera: String,
    lens: String,
    lab_name: String,
    scan_format: String,
    scene_notes: String,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct FolderInspectResult {
    folder_path: String,
    folder_name: String,
    photo_count: usize,
    formats: Vec<String>,
    total_bytes: u64,
    already_in_library: bool,
    already_indexed: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ImportFolderInput {
    folder_path: String,
    existing_roll_id: Option<String>,
    title: Option<String>,
    film_stock: Option<String>,
    camera: Option<String>,
    lens: Option<String>,
    lab_name: Option<String>,
    scene_notes: Option<String>,
    transfer_mode: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct BatchImportItem {
    folder_path: String,
    title: Option<String>,
    film_stock: Option<String>,
    camera: Option<String>,
    lens: Option<String>,
    lab_name: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct BatchImportInput {
    folder_paths: Vec<String>,
    transfer_mode: String,
    film_stock: Option<String>,
    camera: Option<String>,
    lens: Option<String>,
    lab_name: Option<String>,
    #[serde(default)]
    items: Option<Vec<BatchImportItem>>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct BatchImportResult {
    imported_count: usize,
    roll_ids: Vec<String>,
    final_paths: Vec<String>,
}

fn init_database(app_data_dir: &PathBuf) -> Result<(Connection, PathBuf, PathBuf), String> {
    fs::create_dir_all(app_data_dir).map_err(|e| e.to_string())?;
    let cache_dir = app_data_dir.join("cache");
    fs::create_dir_all(&cache_dir).map_err(|e| e.to_string())?;
    let db_path = app_data_dir.join("flimini.sqlite");
    let conn = Connection::open(&db_path).map_err(|e| e.to_string())?;
    conn.pragma_update(None, "journal_mode", "WAL")
        .map_err(|e| e.to_string())?;
    conn.pragma_update(None, "foreign_keys", "ON")
        .map_err(|e| e.to_string())?;
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS app_settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS rolls (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            film_stock TEXT NOT NULL DEFAULT '',
            camera TEXT NOT NULL DEFAULT '',
            lens TEXT NOT NULL DEFAULT '',
            lab_name TEXT NOT NULL DEFAULT '',
            scan_format TEXT NOT NULL DEFAULT '',
            scene_notes TEXT NOT NULL DEFAULT '',
            status TEXT NOT NULL DEFAULT 'pending',
            folder_path TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS photos (
            id TEXT PRIMARY KEY,
            roll_id TEXT NOT NULL REFERENCES rolls(id) ON DELETE CASCADE,
            file_path TEXT NOT NULL,
            file_name TEXT NOT NULL,
            file_ext TEXT NOT NULL,
            file_size INTEGER NOT NULL DEFAULT 0,
            frame_index INTEGER NOT NULL,
            pick_status TEXT NOT NULL DEFAULT 'unflagged',
            rating INTEGER NOT NULL DEFAULT 0,
            rotation INTEGER NOT NULL DEFAULT 0,
            edit_json TEXT NOT NULL DEFAULT '{}',
            created_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_photos_roll_frame ON photos(roll_id, frame_index);
        CREATE TABLE IF NOT EXISTS collections (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            is_system INTEGER NOT NULL DEFAULT 0,
            sort_order INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS collection_photos (
            collection_id TEXT NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
            photo_id TEXT NOT NULL REFERENCES photos(id) ON DELETE CASCADE,
            added_at TEXT NOT NULL,
            PRIMARY KEY (collection_id, photo_id)
        );
        CREATE INDEX IF NOT EXISTS idx_col_photos_col ON collection_photos(collection_id, added_at);",
    )
    .map_err(|e| e.to_string())?;
    let now = Utc::now().to_rfc3339();
    let _ = conn.execute(
        "INSERT OR IGNORE INTO collections (id, name, is_system, sort_order, created_at)
         VALUES ('favorites', '我喜欢的', 1, 0, ?1)",
        params![now],
    );
    let _ = conn.execute(
        "ALTER TABLE photos ADD COLUMN edit_json TEXT NOT NULL DEFAULT '{}'",
        [],
    );
    Ok((conn, db_path, cache_dir))
}

fn read_library_root(conn: &Connection) -> Result<Option<String>, String> {
    conn.query_row(
        "SELECT value FROM app_settings WHERE key = 'library_root'",
        [],
        |row| row.get(0),
    )
    .optional()
    .map_err(|e| e.to_string())
}

fn read_indexed_folders(conn: &Connection) -> Result<HashSet<String>, String> {
    let mut stmt = conn
        .prepare("SELECT folder_path FROM rolls WHERE folder_path IS NOT NULL")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |row| row.get::<_, String>(0))
        .map_err(|e| e.to_string())?;
    let mut set = HashSet::new();
    for p in rows.flatten() {
        set.insert(p.to_lowercase());
    }
    Ok(set)
}

fn inspect_single_path(
    folder_path: &Path,
    library_root: Option<&Path>,
    indexed: &HashSet<String>,
) -> Result<FolderInspectResult, String> {
    let files = scan_folder_readonly(folder_path)?;
    let mut format_set = BTreeSet::new();
    let mut total_bytes: u64 = 0;
    for f in &files {
        format_set.insert(f.ext.clone());
        total_bytes += f.size;
    }
    let path_str = folder_path.to_string_lossy().to_string();
    let folder_name = folder_path
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("已导入胶卷")
        .to_string();
    let already_in_library = library_root
        .map(|root| is_inside_dir(folder_path, root))
        .unwrap_or(false);
    let already_indexed = indexed.contains(&path_str.to_lowercase());
    Ok(FolderInspectResult {
        folder_path: path_str,
        folder_name,
        photo_count: files.len(),
        formats: format_set.into_iter().collect(),
        total_bytes,
        already_in_library,
        already_indexed,
    })
}

static ACTIVE_WARM_ROLLS: OnceLock<Mutex<HashSet<String>>> = OnceLock::new();

fn active_warm_rolls() -> &'static Mutex<HashSet<String>> {
    ACTIVE_WARM_ROLLS.get_or_init(|| Mutex::new(HashSet::new()))
}

fn spawn_warm_roll_job(
    app: AppHandle,
    cache_dir: PathBuf,
    roll_id: String,
    items: Vec<(String, PathBuf)>,
) {
    if items.is_empty() {
        return;
    }
    if let Ok(mut guard) = active_warm_rolls().lock() {
        if !guard.insert(roll_id.clone()) {
            return;
        }
    }
    thread::spawn(move || {
        warm_batch_parallel(cache_dir, items, |done, total| {
            let _ = app.emit(
                "roll-cache-progress",
                RollCacheProgress {
                    roll_id: roll_id.clone(),
                    done,
                    total,
                },
            );
        });
        if let Ok(mut guard) = active_warm_rolls().lock() {
            guard.remove(&roll_id);
        }
    });
}

fn import_one_roll_internal(
    app: &AppHandle,
    state: &State<AppDb>,
    input: ImportFolderInput,
) -> Result<(String, String), String> {
    let src_dir = PathBuf::from(&input.folder_path);
    let scanned = scan_folder_readonly(&src_dir)?;
    if scanned.is_empty() {
        return Err("该文件夹中未找到 JPG / BMP / TIFF / PNG 照片文件".to_string());
    }

    let (library_root_opt, existing_title) = {
        let conn = state.conn.lock().map_err(|e| e.to_string())?;
        let lib = read_library_root(&conn)?;
        let title_from_existing = if let Some(ref eid) = input.existing_roll_id {
            conn.query_row(
                "SELECT title FROM rolls WHERE id = ?1",
                params![eid],
                |row| row.get::<_, String>(0),
            )
            .optional()
            .map_err(|e| e.to_string())?
        } else {
            None
        };
        (lib, title_from_existing)
    };

    let fallback_title = src_dir
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("新导入胶卷")
        .to_string();
    let resolved_title = existing_title
        .or_else(|| {
            input
                .title
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .map(str::to_string)
        })
        .unwrap_or(fallback_title);

    let mode = input.transfer_mode.as_deref().unwrap_or("reference");
    let (final_folder_path, final_files) = match mode {
        "copy" | "move" => {
            let lib_str = library_root_opt
                .ok_or_else(|| "尚未设置胶片总库位置，请先在设置中指定总库文件夹".to_string())?;
            let lib_root = Path::new(&lib_str);
            if is_inside_dir(&src_dir, lib_root) {
                (input.folder_path.clone(), scanned)
            } else {
                verify_writable_dir(lib_root)?;
                let dst_dir = allocate_unique_roll_dir(lib_root, &resolved_title);
                let transferred =
                    transfer_roll_files_safely(&src_dir, &dst_dir, &scanned, mode == "move")?;
                (dst_dir.to_string_lossy().to_string(), transferred)
            }
        }
        _ => (input.folder_path.clone(), scanned),
    };

    let mut format_set = BTreeSet::new();
    for f in &final_files {
        format_set.insert(f.ext.clone());
    }
    let detected_format = format_set.into_iter().collect::<Vec<_>>().join(" / ");
    let now = Utc::now().to_rfc3339();
    let mut warm_items: Vec<(String, PathBuf)> = Vec::with_capacity(final_files.len());

    let roll_id = {
        let mut conn = state.conn.lock().map_err(|e| e.to_string())?;
        let tx = conn.transaction().map_err(|e| e.to_string())?;

        let roll_id = if let Some(existing_id) =
            input.existing_roll_id.filter(|s| !s.trim().is_empty())
        {
            tx.execute("DELETE FROM photos WHERE roll_id = ?1", params![existing_id])
                .map_err(|e| e.to_string())?;
            tx.execute(
                "UPDATE rolls
                 SET status = 'culling',
                     folder_path = ?1,
                     scan_format = CASE WHEN scan_format = '' THEN ?2 ELSE scan_format END,
                     updated_at = ?3
                 WHERE id = ?4",
                params![final_folder_path, detected_format, now, existing_id],
            )
            .map_err(|e| e.to_string())?;
            existing_id
        } else {
            let new_id = Uuid::new_v4().to_string();
            tx.execute(
                "INSERT INTO rolls (
                    id, title, film_stock, camera, lens, lab_name, scan_format,
                    scene_notes, status, folder_path, created_at, updated_at
                ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 'culling', ?9, ?10, ?11)",
                params![
                    new_id,
                    resolved_title,
                    input.film_stock.unwrap_or_default().trim(),
                    input.camera.unwrap_or_default().trim(),
                    input.lens.unwrap_or_default().trim(),
                    input.lab_name.unwrap_or_default().trim(),
                    detected_format,
                    input.scene_notes.unwrap_or_default().trim(),
                    final_folder_path,
                    now,
                    now
                ],
            )
            .map_err(|e| e.to_string())?;
            new_id
        };

        {
            let mut insert_photo = tx
                .prepare(
                    "INSERT INTO photos (
                        id, roll_id, file_path, file_name, file_ext, file_size,
                        frame_index, pick_status, rating, rotation, created_at
                    ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 'unflagged', 0, 0, ?8)",
                )
                .map_err(|e| e.to_string())?;

            for (idx, file) in final_files.iter().enumerate() {
                let photo_id = Uuid::new_v4().to_string();
                insert_photo
                    .execute(params![
                        photo_id,
                        roll_id,
                        file.path,
                        file.name,
                        file.ext,
                        file.size as i64,
                        (idx + 1) as i64,
                        now
                    ])
                    .map_err(|e| e.to_string())?;
                warm_items.push((photo_id, PathBuf::from(&file.path)));
            }
        }

        tx.commit().map_err(|e| e.to_string())?;
        roll_id
    };

    spawn_warm_roll_job(app.clone(), state.cache_dir.clone(), roll_id.clone(), warm_items);
    Ok((roll_id, final_folder_path))
}

#[tauri::command]
fn ping_core(state: State<AppDb>) -> Result<CoreStatus, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let mode: String = conn
        .pragma_query_value(None, "journal_mode", |row| row.get(0))
        .map_err(|e| e.to_string())?;
    Ok(CoreStatus {
        app_name: "Flimini".to_string(),
        version: env!("CARGO_PKG_VERSION").to_string(),
        sqlite_wal: mode.eq_ignore_ascii_case("wal"),
        db_path: state.path.to_string_lossy().to_string(),
    })
}

#[tauri::command]
fn get_library_config(app: AppHandle, state: State<AppDb>) -> Result<LibraryConfig, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let library_root = read_library_root(&conn)?;
    let suggested_default = suggest_default_library_root(&app);
    Ok(LibraryConfig {
        library_root,
        suggested_default,
    })
}

#[tauri::command]
fn set_library_root(state: State<AppDb>, library_root: String) -> Result<SetLibraryResult, String> {
    let trimmed = library_root.trim();
    if trimmed.is_empty() {
        return Err("胶片总库路径不能为空".to_string());
    }
    let root_path = Path::new(trimmed);
    verify_writable_dir(root_path)?;

    let indexed = {
        let conn = state.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO app_settings (key, value) VALUES ('library_root', ?1)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![trimmed],
        )
        .map_err(|e| e.to_string())?;
        read_indexed_folders(&conn)?
    };

    let discovered_paths = discover_roll_folders(&[trimmed.to_string()])?;
    let mut discovered_unindexed = Vec::new();
    for p in discovered_paths {
        if let Ok(info) = inspect_single_path(&p, Some(root_path), &indexed) {
            if !info.already_indexed && info.photo_count > 0 {
                discovered_unindexed.push(info);
            }
        }
    }

    Ok(SetLibraryResult {
        library_root: trimmed.to_string(),
        discovered_unindexed,
    })
}

#[tauri::command]
fn list_rolls(state: State<AppDb>) -> Result<Vec<RollSummary>, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn
        .prepare(
            "SELECT
                r.id, r.title, COALESCE(r.film_stock, ''), COALESCE(r.camera, ''),
                COALESCE(r.lens, ''), COALESCE(r.lab_name, ''), COALESCE(r.scan_format, ''),
                COALESCE(r.scene_notes, ''), r.status, r.folder_path,
                r.created_at, r.updated_at,
                COUNT(p.id) AS total_photos,
                COALESCE(SUM(CASE WHEN p.pick_status = 'picked' THEN 1 ELSE 0 END), 0) AS picked_count,
                COALESCE(SUM(CASE WHEN p.pick_status = 'rejected' THEN 1 ELSE 0 END), 0) AS rejected_count,
                COALESCE(GROUP_CONCAT(DISTINCT p.file_ext), '') AS formats_csv
             FROM rolls r
             LEFT JOIN photos p ON p.roll_id = r.id
             GROUP BY r.id
             ORDER BY r.updated_at DESC",
        )
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map([], |row| {
            let formats_csv: String = row.get(15)?;
            let formats: Vec<String> = formats_csv
                .split(',')
                .filter(|s| !s.trim().is_empty())
                .map(|s| s.to_string())
                .collect();
            Ok(RollSummary {
                id: row.get(0)?,
                title: row.get(1)?,
                film_stock: row.get(2)?,
                camera: row.get(3)?,
                lens: row.get(4)?,
                lab_name: row.get(5)?,
                scan_format: row.get(6)?,
                scene_notes: row.get(7)?,
                status: row.get(8)?,
                folder_path: row.get(9)?,
                created_at: row.get(10)?,
                updated_at: row.get(11)?,
                total_photos: row.get(12)?,
                picked_count: row.get(13)?,
                rejected_count: row.get(14)?,
                formats,
                cover_thumbs: Vec::new(),
            })
        })
        .map_err(|e| e.to_string())?;

    let mut result = Vec::new();
    for item in rows {
        result.push(item.map_err(|e| e.to_string())?);
    }

    let mut cover_stmt = conn
        .prepare("SELECT id, COALESCE(edit_json, '{}') FROM photos WHERE roll_id = ?1 ORDER BY frame_index ASC LIMIT 3")
        .map_err(|e| e.to_string())?;

    for roll in &mut result {
        if roll.total_photos == 0 {
            continue;
        }
        let items: Vec<(String, String)> = cover_stmt
            .query_map(params![roll.id], |row| Ok((row.get(0)?, row.get(1)?)))
            .map_err(|e| e.to_string())?
            .filter_map(|r| r.ok())
            .collect();
        for (pid, edit_json) in items {
            if let Some(p) = resolve_display_thumb(&state.cache_dir, &pid, &edit_json) {
                roll.cover_thumbs.push(p);
            }
        }
    }

    Ok(result)
}

#[tauri::command]
fn create_roll(state: State<AppDb>, input: CreateRollInput) -> Result<String, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let id = Uuid::new_v4().to_string();
    let now = Utc::now().to_rfc3339();
    let title = if input.title.trim().is_empty() {
        if !input.film_stock.trim().is_empty() {
            input.film_stock.trim().to_string()
        } else {
            "未命名胶卷".to_string()
        }
    } else {
        input.title.trim().to_string()
    };

    conn.execute(
        "INSERT INTO rolls (
            id, title, film_stock, camera, lens, lab_name, scan_format,
            scene_notes, status, folder_path, created_at, updated_at
        ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 'pending', NULL, ?9, ?10)",
        params![
            id,
            title,
            input.film_stock.trim(),
            input.camera.trim(),
            input.lens.trim(),
            input.lab_name.trim(),
            input.scan_format.trim(),
            input.scene_notes.trim(),
            now,
            now
        ],
    )
    .map_err(|e| e.to_string())?;
    Ok(id)
}

#[tauri::command]
async fn inspect_folders_batch(
    app: AppHandle,
    folder_paths: Vec<String>,
) -> Result<Vec<FolderInspectResult>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppDb>();
        let (lib_root, indexed) = {
            let conn = state.conn.lock().map_err(|e| e.to_string())?;
            (read_library_root(&conn)?, read_indexed_folders(&conn)?)
        };
        let lib_path = lib_root.as_deref().map(Path::new);
        let discovered = discover_roll_folders(&folder_paths)?;
        let mut results = Vec::new();
        for p in discovered {
            if let Ok(info) = inspect_single_path(&p, lib_path, &indexed) {
                if info.photo_count > 0 {
                    results.push(info);
                }
            }
        }
        Ok(results)
    })
    .await
    .map_err(|e| format!("扫描文件夹任务失败: {e}"))?
}

#[tauri::command]
async fn import_folder_to_roll(
    app: AppHandle,
    input: ImportFolderInput,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppDb>();
        let (roll_id, _) = import_one_roll_internal(&app, &state, input)?;
        Ok(roll_id)
    })
    .await
    .map_err(|e| format!("导入任务失败: {e}"))?
}

#[tauri::command]
async fn import_folders_batch(
    app: AppHandle,
    input: BatchImportInput,
) -> Result<BatchImportResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppDb>();
        let mut roll_ids = Vec::new();
        let mut final_paths = Vec::new();
        if let Some(items) = input.items.filter(|v| !v.is_empty()) {
            for item in items {
                let title = item.title.filter(|s| !s.trim().is_empty());
                let film_stock = item
                    .film_stock
                    .filter(|s| !s.trim().is_empty())
                    .or_else(|| input.film_stock.clone());
                let camera = item
                    .camera
                    .filter(|s| !s.trim().is_empty())
                    .or_else(|| input.camera.clone());
                let lens = item
                    .lens
                    .filter(|s| !s.trim().is_empty())
                    .or_else(|| input.lens.clone());
                let lab_name = item
                    .lab_name
                    .filter(|s| !s.trim().is_empty())
                    .or_else(|| input.lab_name.clone());
                let (roll_id, final_path) = import_one_roll_internal(
                    &app,
                    &state,
                    ImportFolderInput {
                        folder_path: item.folder_path,
                        existing_roll_id: None,
                        title,
                        film_stock,
                        camera,
                        lens,
                        lab_name,
                        scene_notes: None,
                        transfer_mode: Some(input.transfer_mode.clone()),
                    },
                )?;
                roll_ids.push(roll_id);
                final_paths.push(final_path);
            }
        } else {
            for folder_path in input.folder_paths {
                let (roll_id, final_path) = import_one_roll_internal(
                    &app,
                    &state,
                    ImportFolderInput {
                        folder_path,
                        existing_roll_id: None,
                        title: None,
                        film_stock: input.film_stock.clone(),
                        camera: input.camera.clone(),
                        lens: input.lens.clone(),
                        lab_name: input.lab_name.clone(),
                        scene_notes: None,
                        transfer_mode: Some(input.transfer_mode.clone()),
                    },
                )?;
                roll_ids.push(roll_id);
                final_paths.push(final_path);
            }
        }
        Ok(BatchImportResult {
            imported_count: roll_ids.len(),
            roll_ids,
            final_paths,
        })
    })
    .await
    .map_err(|e| format!("批量导入任务失败: {e}"))?
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct AppendFoldersInput {
    roll_id: String,
    folder_paths: Vec<String>,
    transfer_mode: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct AppendFoldersResult {
    added_photos: usize,
    added_folders: usize,
}

#[tauri::command]
async fn append_folders_to_roll(
    app: AppHandle,
    input: AppendFoldersInput,
) -> Result<AppendFoldersResult, String> {
    tauri::async_runtime::spawn_blocking(move || -> Result<AppendFoldersResult, String> {
        let state = app.state::<AppDb>();
        let discovered = discover_roll_folders(&input.folder_paths)?;
        let folders_to_add = if discovered.is_empty() {
            input.folder_paths.iter().map(PathBuf::from).collect::<Vec<_>>()
        } else {
            discovered
        };
        if folders_to_add.is_empty() {
            return Err("未在所选目录中检测到支持的照片文件".to_string());
        }

        let library_root: Option<PathBuf> = {
            let conn = state.conn.lock().map_err(|e| e.to_string())?;
            get_setting(&conn, "library_root").map(PathBuf::from)
        };
        let mode = input
            .transfer_mode
            .as_deref()
            .unwrap_or("reference")
            .to_lowercase();

        let mut added_photos = 0usize;
        let mut added_folders = 0usize;
        let mut warm_items: Vec<(String, PathBuf)> = Vec::new();
        let mut first_final_dir: Option<String> = None;

        for raw_dir in folders_to_add {
            let scanned = scan_folder_readonly(&raw_dir)?;
            if scanned.is_empty() {
                continue;
            }
            let already_in_lib = library_root
                .as_ref()
                .map(|root| is_inside_dir(&raw_dir, root))
                .unwrap_or(false);

            let (final_dir, final_files) =
                if (mode == "move" || mode == "copy") && !already_in_lib {
                    let lib_root = library_root
                        .as_ref()
                        .ok_or_else(|| "请先设置胶片总库目录，再使用转移或复制功能".to_string())?;
                    let folder_label = raw_dir
                        .file_name()
                        .and_then(|s| s.to_str())
                        .unwrap_or("Roll");
                    let target_dir = allocate_unique_roll_dir(lib_root, folder_label);
                    let delete_source = mode == "move";
                    let transferred = transfer_roll_files_safely(
                        &raw_dir,
                        &target_dir,
                        &scanned,
                        delete_source,
                    )?;
                    (target_dir, transferred)
                } else {
                    (raw_dir.clone(), scanned)
                };

            if first_final_dir.is_none() {
                first_final_dir = Some(final_dir.to_string_lossy().to_string());
            }

            let mut conn = state.conn.lock().map_err(|e| e.to_string())?;
            let tx = conn.transaction().map_err(|e| e.to_string())?;

            let existing_paths: HashSet<String> = {
                let mut stmt = tx
                    .prepare("SELECT file_path FROM photos WHERE roll_id = ?1")
                    .map_err(|e| e.to_string())?;
                let rows = stmt
                    .query_map(params![input.roll_id], |r| r.get::<_, String>(0))
                    .map_err(|e| e.to_string())?;
                rows.filter_map(|r| r.ok()).collect()
            };

            let mut next_frame: i64 = tx
                .query_row(
                    "SELECT COALESCE(MAX(frame_index), 0) FROM photos WHERE roll_id = ?1",
                    params![input.roll_id],
                    |r| r.get(0),
                )
                .unwrap_or(0)
                + 1;

            let mut folder_added = 0usize;
            let now_ts = Utc::now().to_rfc3339();
            {
                let mut insert_stmt = tx
                    .prepare(
                        "INSERT INTO photos (
                            id, roll_id, file_path, file_name, file_ext, file_size,
                            frame_index, pick_status, rating, rotation, created_at
                        ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 'unflagged', 0, 0, ?8)",
                    )
                    .map_err(|e| e.to_string())?;
                for file in final_files {
                    if existing_paths.contains(&file.path) {
                        continue;
                    }
                    let pid = Uuid::new_v4().to_string();
                    insert_stmt
                        .execute(params![
                            pid,
                            input.roll_id,
                            file.path,
                            file.name,
                            file.ext,
                            file.size as i64,
                            next_frame,
                            now_ts,
                        ])
                        .map_err(|e| e.to_string())?;
                    warm_items.push((pid, PathBuf::from(file.path)));
                    next_frame += 1;
                    folder_added += 1;
                }
            }

            let now = Utc::now().to_rfc3339();
            tx.execute(
                "UPDATE rolls
                 SET status = CASE WHEN status = 'pending' THEN 'culling' ELSE status END,
                     folder_path = COALESCE(folder_path, ?1),
                     updated_at = ?2
                 WHERE id = ?3",
                params![first_final_dir, now, input.roll_id],
            )
            .map_err(|e| e.to_string())?;
            tx.commit().map_err(|e| e.to_string())?;

            if folder_added > 0 {
                added_photos += folder_added;
                added_folders += 1;
            }
        }

        if !warm_items.is_empty() {
            spawn_warm_roll_job(
                app.clone(),
                state.cache_dir.clone(),
                input.roll_id.clone(),
                warm_items,
            );
        }

        Ok(AppendFoldersResult {
            added_photos,
            added_folders,
        })
    })
    .await
    .map_err(|e| format!("追加项目文件夹失败: {e}"))?
}

#[tauri::command]
async fn open_temp_photos(
    app: AppHandle,
    file_paths: Vec<String>,
) -> Result<RollSummary, String> {
    tauri::async_runtime::spawn_blocking(move || -> Result<RollSummary, String> {
        let state = app.state::<AppDb>();
        let mut valid_files: Vec<(PathBuf, String, String, u64)> = Vec::new();
        for raw in file_paths {
            let p = PathBuf::from(&raw);
            if !p.is_file() {
                continue;
            }
            let ext = p
                .extension()
                .and_then(|s| s.to_str())
                .map(|s| s.to_uppercase())
                .unwrap_or_default();
            if !matches!(ext.as_str(), "JPG" | "JPEG" | "PNG" | "BMP" | "TIF" | "TIFF") {
                continue;
            }
            let file_name = p
                .file_name()
                .and_then(|s| s.to_str())
                .unwrap_or("photo")
                .to_string();
            let file_size = fs::metadata(&p).map(|m| m.len()).unwrap_or(0);
            valid_files.push((p, file_name, ext, file_size));
        }
        if valid_files.is_empty() {
            return Err("未选择支持的照片文件（JPG / PNG / BMP / TIFF）".to_string());
        }

        let roll_id = format!("temp_{}", Uuid::new_v4());
        let now = Utc::now().to_rfc3339();
        let title = if valid_files.len() == 1 {
            valid_files[0].1.clone()
        } else {
            format!("打开的图片（{} 张）", valid_files.len())
        };
        let mut warm_items: Vec<(String, PathBuf)> = Vec::new();
        let mut formats_set: BTreeSet<String> = BTreeSet::new();

        {
            let mut conn = state.conn.lock().map_err(|e| e.to_string())?;
            let tx = conn.transaction().map_err(|e| e.to_string())?;
            tx.execute(
                "INSERT INTO rolls (id, title, film_stock, camera, lens, lab_name, scan_format, scene_notes, status, folder_path, created_at, updated_at)
                 VALUES (?1, ?2, '', '', '', '', '', '', 'temp', NULL, ?3, ?4)",
                params![roll_id, title, now, now],
            )
            .map_err(|e| e.to_string())?;
            {
                let mut stmt = tx
                    .prepare(
                        "INSERT INTO photos (
                            id, roll_id, file_path, file_name, file_ext, file_size,
                            frame_index, pick_status, rating, rotation, created_at
                        ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 'unflagged', 0, 0, ?8)",
                    )
                    .map_err(|e| e.to_string())?;
                for (idx, (p, fname, ext, fsize)) in valid_files.iter().enumerate() {
                    let pid = Uuid::new_v4().to_string();
                    stmt.execute(params![
                        pid,
                        roll_id,
                        p.to_string_lossy().to_string(),
                        fname,
                        ext,
                        *fsize as i64,
                        (idx + 1) as i64,
                        now,
                    ])
                    .map_err(|e| e.to_string())?;
                    formats_set.insert(ext.clone());
                    warm_items.push((pid, p.clone()));
                }
            }
            tx.commit().map_err(|e| e.to_string())?;
        }

        spawn_warm_roll_job(
            app.clone(),
            state.cache_dir.clone(),
            roll_id.clone(),
            warm_items,
        );

        Ok(RollSummary {
            id: roll_id,
            title,
            film_stock: String::new(),
            camera: String::new(),
            lens: String::new(),
            lab_name: String::new(),
            scan_format: String::new(),
            scene_notes: String::new(),
            status: "temp".to_string(),
            folder_path: None,
            total_photos: valid_files.len() as i64,
            picked_count: 0,
            rejected_count: 0,
            formats: formats_set.into_iter().collect(),
            cover_thumbs: Vec::new(),
            created_at: now.clone(),
            updated_at: now,
        })
    })
    .await
    .map_err(|e| format!("临时打开照片失败: {e}"))?
}

#[tauri::command]
fn warm_roll_cache(app: AppHandle, state: State<AppDb>, roll_id: String) -> Result<usize, String> {
    let items: Vec<(String, PathBuf)> = {
        let conn = state.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare("SELECT id, file_path FROM photos WHERE roll_id = ?1 ORDER BY frame_index ASC")
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![roll_id], |row| {
                let id: String = row.get(0)?;
                let path: String = row.get(1)?;
                Ok((id, PathBuf::from(path)))
            })
            .map_err(|e| e.to_string())?;
        rows.filter_map(|r| r.ok()).collect()
    };
    let count = items.len();
    spawn_warm_roll_job(app, state.cache_dir.clone(), roll_id, items);
    Ok(count)
}

#[tauri::command]
fn list_roll_photos(state: State<AppDb>, roll_id: String) -> Result<Vec<PhotoItem>, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn
        .prepare(
            "SELECT id, roll_id, file_path, file_name, file_ext, file_size,
                    frame_index, pick_status, rating, rotation, COALESCE(edit_json, '{}')
             FROM photos
             WHERE roll_id = ?1
             ORDER BY frame_index ASC",
        )
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map(params![roll_id], |row| {
            let id: String = row.get(0)?;
            let edit_json: String = row.get(10)?;
            let thumb_path = resolve_display_thumb(&state.cache_dir, &id, &edit_json);
            let preview = cached_file_path(&state.cache_dir, &id, CacheTier::Preview);
            Ok(PhotoItem {
                id,
                roll_id: row.get(1)?,
                file_path: row.get(2)?,
                file_name: row.get(3)?,
                file_ext: row.get(4)?,
                file_size: row.get(5)?,
                frame_index: row.get(6)?,
                pick_status: row.get(7)?,
                rating: row.get(8)?,
                rotation: row.get(9)?,
                edit_json,
                thumb_path,
                preview_path: preview
                    .exists()
                    .then(|| preview.to_string_lossy().to_string()),
            })
        })
        .map_err(|e| e.to_string())?;

    let mut result = Vec::new();
    for item in rows {
        result.push(item.map_err(|e| e.to_string())?);
    }
    Ok(result)
}

#[tauri::command]
async fn get_photo_cached_path(
    app: AppHandle,
    photo_id: String,
    tier: String,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppDb>();
        let (src_path, cache_dir): (String, PathBuf) = {
            let conn = state.conn.lock().map_err(|e| e.to_string())?;
            let p = conn
                .query_row(
                    "SELECT file_path FROM photos WHERE id = ?1",
                    params![photo_id],
                    |row| row.get(0),
                )
                .map_err(|e| format!("未找到照片记录: {e}"))?;
            (p, state.cache_dir.clone())
        };
        let cached = if tier == "preview" {
            ensure_preview_with_thumb(&cache_dir, &photo_id, Path::new(&src_path))?
        } else {
            ensure_cached(&cache_dir, &photo_id, Path::new(&src_path), CacheTier::Thumb)?
        };
        Ok(cached.to_string_lossy().to_string())
    })
    .await
    .map_err(|e| format!("解码缓存任务失败: {e}"))?
}

#[tauri::command]
fn update_photo_culling(
    state: State<AppDb>,
    photo_id: String,
    pick_status: Option<String>,
    rating: Option<i64>,
    rotation: Option<i64>,
) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    if let Some(status) = pick_status {
        if !matches!(status.as_str(), "unflagged" | "picked" | "rejected") {
            return Err("无效的选片状态".to_string());
        }
        conn.execute(
            "UPDATE photos SET pick_status = ?1 WHERE id = ?2",
            params![status, photo_id],
        )
        .map_err(|e| e.to_string())?;
    }
    if let Some(r) = rating {
        let clamped = r.clamp(0, 5);
        conn.execute(
            "UPDATE photos SET rating = ?1 WHERE id = ?2",
            params![clamped, photo_id],
        )
        .map_err(|e| e.to_string())?;
    }
    if let Some(rot) = rotation {
        let normalized = rot.rem_euclid(360);
        conn.execute(
            "UPDATE photos SET rotation = ?1 WHERE id = ?2",
            params![normalized, photo_id],
        )
        .map_err(|e| e.to_string())?;
    }
    let now = Utc::now().to_rfc3339();
    conn.execute(
        "UPDATE rolls SET updated_at = ?1 WHERE id = (SELECT roll_id FROM photos WHERE id = ?2)",
        params![now, photo_id],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn update_photo_edit(
    state: State<AppDb>,
    photo_id: String,
    rotation: i64,
    edit_json: String,
) -> Result<Option<String>, String> {
    {
        let conn = state.conn.lock().map_err(|e| e.to_string())?;
        let normalized = rotation.rem_euclid(360);
        conn.execute(
            "UPDATE photos SET rotation = ?1, edit_json = ?2 WHERE id = ?3",
            params![normalized, edit_json, photo_id],
        )
        .map_err(|e| e.to_string())?;
        let now = Utc::now().to_rfc3339();
        conn.execute(
            "UPDATE rolls SET updated_at = ?1 WHERE id = (SELECT roll_id FROM photos WHERE id = ?2)",
            params![now, photo_id],
        )
        .map_err(|e| e.to_string())?;
    }
    Ok(resolve_display_thumb(&state.cache_dir, &photo_id, &edit_json))
}

#[tauri::command]
fn update_roll_status(state: State<AppDb>, roll_id: String, status: String) -> Result<(), String> {
    if !matches!(status.as_str(), "pending" | "culling" | "archived") {
        return Err("无效的胶卷状态".to_string());
    }
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let now = Utc::now().to_rfc3339();
    conn.execute(
        "UPDATE rolls SET status = ?1, updated_at = ?2 WHERE id = ?3",
        params![status, now, roll_id],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ExportRequest {
    roll_id: String,
    photo_ids: Vec<String>,
    output_dir: String,
    format: String,
    quality: u8,
    max_long_edge: u32,
    naming_rule: String,
    write_exif: bool,
    #[serde(default)]
    border: BorderConfig,
    #[serde(default)]
    watermark: WatermarkConfig,
}

#[tauri::command]
fn export_roll_photos(
    app: AppHandle,
    state: State<AppDb>,
    request: ExportRequest,
) -> Result<usize, String> {
    if request.photo_ids.is_empty() {
        return Err("没有可导出的照片".to_string());
    }
    let (meta, jobs): (ExportRollMeta, Vec<ExportPhotoJob>) = {
        let conn = state.conn.lock().map_err(|e| e.to_string())?;
        if let Some(col_id) = request.roll_id.strip_prefix("col:") {
            let col_name: String = conn
                .query_row(
                    "SELECT name FROM collections WHERE id = ?1",
                    params![col_id],
                    |row| row.get(0),
                )
                .unwrap_or_else(|_| "清单导出".to_string());
            let meta = ExportRollMeta {
                title: col_name,
                film_stock: String::new(),
                camera: String::new(),
                lens: String::new(),
                lab_name: String::new(),
            };
            let mut stmt = conn
                .prepare(
                    "SELECT p.id, p.file_path, p.file_name, p.frame_index, p.rotation, COALESCE(p.edit_json, '{}')
                     FROM collection_photos cp
                     INNER JOIN photos p ON p.id = cp.photo_id
                     WHERE cp.collection_id = ?1
                     ORDER BY cp.added_at ASC",
                )
                .map_err(|e| e.to_string())?;
            let id_set: HashSet<String> = request.photo_ids.iter().cloned().collect();
            let rows = stmt
                .query_map(params![col_id], |row| {
                    Ok((
                        row.get::<_, String>(0)?,
                        ExportPhotoJob {
                            file_path: row.get(1)?,
                            file_name: row.get(2)?,
                            frame_index: row.get(3)?,
                            rotation: row.get(4)?,
                            edit_json: row.get(5)?,
                        },
                    ))
                })
                .map_err(|e| e.to_string())?;
            let mut list = Vec::new();
            let mut idx = 1i64;
            for item in rows.flatten() {
                if id_set.contains(&item.0) {
                    let mut job = item.1;
                    job.frame_index = idx;
                    idx += 1;
                    list.push(job);
                }
            }
            (meta, list)
        } else {
            let meta = conn
                .query_row(
                    "SELECT title, COALESCE(film_stock, ''), COALESCE(camera, ''),
                            COALESCE(lens, ''), COALESCE(lab_name, '')
                     FROM rolls WHERE id = ?1",
                    params![request.roll_id],
                    |row| {
                        Ok(ExportRollMeta {
                            title: row.get(0)?,
                            film_stock: row.get(1)?,
                            camera: row.get(2)?,
                            lens: row.get(3)?,
                            lab_name: row.get(4)?,
                        })
                    },
                )
                .map_err(|e| format!("读取胶卷信息失败: {e}"))?;

            let mut stmt = conn
                .prepare(
                    "SELECT id, file_path, file_name, frame_index, rotation, COALESCE(edit_json, '{}')
                     FROM photos
                     WHERE roll_id = ?1
                     ORDER BY frame_index ASC",
                )
                .map_err(|e| e.to_string())?;

            let id_set: HashSet<String> = request.photo_ids.iter().cloned().collect();
            let rows = stmt
                .query_map(params![request.roll_id], |row| {
                    Ok((
                        row.get::<_, String>(0)?,
                        ExportPhotoJob {
                            file_path: row.get(1)?,
                            file_name: row.get(2)?,
                            frame_index: row.get(3)?,
                            rotation: row.get(4)?,
                            edit_json: row.get(5)?,
                        },
                    ))
                })
                .map_err(|e| e.to_string())?;

            let mut list = Vec::new();
            for item in rows.flatten() {
                if id_set.contains(&item.0) {
                    list.push(item.1);
                }
            }
            (meta, list)
        }
    };

    let count = jobs.len();
    if count == 0 {
        return Err("未找到匹配的待导出照片".to_string());
    }

    let opts = ExportOptions {
        output_dir: PathBuf::from(&request.output_dir),
        format: request.format,
        quality: request.quality,
        max_long_edge: request.max_long_edge,
        naming_rule: request.naming_rule,
        write_exif: request.write_exif,
        border: request.border,
        watermark: request.watermark,
    };

    thread::spawn(move || {
        run_export_batch(jobs, meta, opts, |ev| {
            let _ = app.emit("export-progress", ev);
        });
    });

    Ok(count)
}

#[tauri::command]
async fn get_photo_histogram_sample(app: AppHandle, photo_id: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppDb>();
        let (src_path, cache_dir): (String, PathBuf) = {
            let conn = state.conn.lock().map_err(|e| e.to_string())?;
            let p = conn
                .query_row(
                    "SELECT file_path FROM photos WHERE id = ?1",
                    params![photo_id],
                    |row| row.get(0),
                )
                .map_err(|e| format!("未找到照片记录: {e}"))?;
            (p, state.cache_dir.clone())
        };
        let thumb = ensure_cached(&cache_dir, &photo_id, Path::new(&src_path), CacheTier::Thumb)?;
        let img = image::ImageReader::open(&thumb)
            .map_err(|e| e.to_string())?
            .with_guessed_format()
            .map_err(|e| e.to_string())?
            .decode()
            .map_err(|e| e.to_string())?;
        let small = img.thumbnail(48, 48).to_rgb8();
        Ok(base64::engine::general_purpose::STANDARD.encode(small.into_raw()))
    })
    .await
    .map_err(|e| format!("计算直方图失败: {e}"))?
}

#[tauri::command]
async fn compute_auto_enhance(
    app: AppHandle,
    photo_id: String,
) -> Result<AutoEnhanceResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppDb>();
        let (src_path, edit_json, cache_dir): (String, String, PathBuf) = {
            let conn = state.conn.lock().map_err(|e| e.to_string())?;
            let (p, ej) = conn
                .query_row(
                    "SELECT file_path, edit_json FROM photos WHERE id = ?1",
                    params![photo_id],
                    |row| Ok((row.get(0)?, row.get(1)?)),
                )
                .map_err(|e| format!("未找到照片记录: {e}"))?;
            (p, ej, state.cache_dir.clone())
        };
        let thumb = ensure_cached(&cache_dir, &photo_id, Path::new(&src_path), CacheTier::Thumb)?;
        analyze_auto_enhance(&thumb, Some(&edit_json))
    })
    .await
    .map_err(|e| format!("自动美化分析失败: {e}"))?
}

#[tauri::command]
fn sync_color_to_roll(
    state: State<AppDb>,
    roll_id: String,
    scope: String,
    color: ColorGradePatch,
) -> Result<usize, String> {
    let mut conn = state.conn.lock().map_err(|e| e.to_string())?;
    let tx = conn.transaction().map_err(|e| e.to_string())?;
    let rows: Vec<(String, String)> = {
        let sql = if scope == "picked" {
            "SELECT id, COALESCE(edit_json, '{}') FROM photos WHERE roll_id = ?1 AND pick_status = 'picked'"
        } else {
            "SELECT id, COALESCE(edit_json, '{}') FROM photos WHERE roll_id = ?1"
        };
        let mut stmt = tx.prepare(sql).map_err(|e| e.to_string())?;
        let mapped = stmt
            .query_map(params![roll_id], |row| Ok((row.get(0)?, row.get(1)?)))
            .map_err(|e| e.to_string())?;
        mapped.filter_map(|r| r.ok()).collect()
    };

    let count = rows.len();
    let mut updated_pairs: Vec<(String, String)> = Vec::with_capacity(count);
    {
        let mut update_stmt = tx
            .prepare("UPDATE photos SET edit_json = ?1 WHERE id = ?2")
            .map_err(|e| e.to_string())?;
        for (pid, raw_json) in rows {
            let mut obj = serde_json::from_str::<serde_json::Value>(&raw_json)
                .ok()
                .and_then(|v| v.as_object().cloned())
                .unwrap_or_default();
            obj.insert("temperature".into(), serde_json::json!(color.temperature));
            obj.insert("tint".into(), serde_json::json!(color.tint));
            obj.insert("exposure".into(), serde_json::json!(color.exposure));
            obj.insert("highlights".into(), serde_json::json!(color.highlights));
            obj.insert("shadows".into(), serde_json::json!(color.shadows));
            obj.insert("contrast".into(), serde_json::json!(color.contrast));
            obj.insert("vibrance".into(), serde_json::json!(color.vibrance));
            obj.insert("invert".into(), serde_json::json!(color.invert));
            obj.insert("negEnabled".into(), serde_json::json!(color.neg_enabled));
            obj.insert("negMode".into(), serde_json::json!(color.neg_mode));
            obj.insert("negBaseRgb".into(), serde_json::json!(color.neg_base_rgb));
            obj.insert("negDLow".into(), serde_json::json!(color.neg_d_low));
            obj.insert("negDHigh".into(), serde_json::json!(color.neg_d_high));
            obj.insert("negGamma".into(), serde_json::json!(color.neg_gamma));
            obj.insert("negBlack".into(), serde_json::json!(color.neg_black));
            obj.insert("negRoll".into(), serde_json::json!(color.neg_roll));
            obj.insert("curveRgb".into(), serde_json::json!(color.curve_rgb));
            obj.insert("curveR".into(), serde_json::json!(color.curve_r));
            obj.insert("curveG".into(), serde_json::json!(color.curve_g));
            obj.insert("curveB".into(), serde_json::json!(color.curve_b));
            let merged = serde_json::Value::Object(obj).to_string();
            update_stmt
                .execute(params![merged, pid])
                .map_err(|e| e.to_string())?;
            updated_pairs.push((pid, merged));
        }
    }

    let now = Utc::now().to_rfc3339();
    tx.execute(
        "UPDATE rolls SET updated_at = ?1 WHERE id = ?2",
        params![now, roll_id],
    )
    .map_err(|e| e.to_string())?;
    tx.commit().map_err(|e| e.to_string())?;
    drop(conn);

    // Parallel-refresh derived rendered thumbnails for the synced roll
    let cache_dir = state.cache_dir.clone();
    updated_pairs.par_iter().for_each(|(pid, merged)| {
        let raw_thumb = cached_file_path(&cache_dir, pid, CacheTier::Thumb);
        if raw_thumb.exists() {
            let _ = ensure_rendered_thumb(&cache_dir, pid, &raw_thumb, merged);
        }
    });
    Ok(count)
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct AutoOrientChange {
    photo_id: String,
    prev_rotation: i64,
    next_rotation: i64,
    confidence: f32,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct AutoOrientProgress {
    roll_id: String,
    done: usize,
    total: usize,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct AutoOrientFailure {
    photo_id: String,
    file_name: String,
    error: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct AutoOrientResult {
    scanned: usize,
    rotated_count: usize,
    changes: Vec<AutoOrientChange>,
    failed_count: usize,
    failures: Vec<AutoOrientFailure>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RotationRestoreItem {
    photo_id: String,
    rotation: i64,
}

#[tauri::command]
async fn auto_orient_roll(
    app: AppHandle,
    state: State<'_, AppDb>,
    roll_id: String,
) -> Result<AutoOrientResult, String> {
    let (cache_dir, photos): (PathBuf, Vec<(String, String, i64)>) = {
        let conn = state.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                "SELECT id, file_path, rotation FROM photos WHERE roll_id = ?1 ORDER BY frame_index ASC",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![roll_id], |row| {
                Ok((row.get(0)?, row.get(1)?, row.get(2)?))
            })
            .map_err(|e| e.to_string())?;
        let list = rows.filter_map(|r| r.ok()).collect();
        (state.cache_dir.clone(), list)
    };

    let total = photos.len();
    let app_clone = app.clone();
    let roll_id_clone = roll_id.clone();

    let (changes, failures) = tauri::async_runtime::spawn_blocking(
        move || -> Result<(Vec<AutoOrientChange>, Vec<AutoOrientFailure>), String> {
            let engine = orientation::get_or_init_engine(&app_clone)?;
            let done_counter = Arc::new(AtomicUsize::new(0));
            let outcomes: Vec<Result<Option<AutoOrientChange>, AutoOrientFailure>> = photos
                .into_par_iter()
                .map(|(pid, file_path, prev_rot)| {
                    let outcome = (|| -> Result<Option<AutoOrientChange>, String> {
                        let thumb =
                            ensure_cached(&cache_dir, &pid, Path::new(&file_path), CacheTier::Thumb)?;
                        let (pred_rot, conf) =
                            orientation::predict_correction_with_engine(engine, &thumb)?;
                        if conf >= 0.72 && pred_rot != prev_rot {
                            Ok(Some(AutoOrientChange {
                                photo_id: pid.clone(),
                                prev_rotation: prev_rot,
                                next_rotation: pred_rot,
                                confidence: conf,
                            }))
                        } else {
                            Ok(None)
                        }
                    })();
                    let done = done_counter.fetch_add(1, Ordering::Relaxed) + 1;
                    let _ = app_clone.emit(
                        "auto-orient-progress",
                        AutoOrientProgress {
                            roll_id: roll_id_clone.clone(),
                            done,
                            total,
                        },
                    );
                    match outcome {
                        Ok(change) => Ok(change),
                        Err(error) => Err(AutoOrientFailure {
                            file_name: Path::new(&file_path)
                                .file_name()
                                .and_then(|n| n.to_str())
                                .unwrap_or(&file_path)
                                .to_string(),
                            photo_id: pid,
                            error,
                        }),
                    }
                })
                .collect();

            let mut changes = Vec::new();
            let mut failures = Vec::new();
            for outcome in outcomes {
                match outcome {
                    Ok(Some(change)) => changes.push(change),
                    Ok(None) => {}
                    Err(failure) => failures.push(failure),
                }
            }
            Ok((changes, failures))
        },
    )
    .await
    .map_err(|e| format!("后台任务失败: {e}"))??;

    if !changes.is_empty() {
        let mut conn = state.conn.lock().map_err(|e| e.to_string())?;
        let tx = conn.transaction().map_err(|e| e.to_string())?;
        {
            let mut stmt = tx
                .prepare("UPDATE photos SET rotation = ?1 WHERE id = ?2")
                .map_err(|e| e.to_string())?;
            for c in &changes {
                stmt.execute(params![c.next_rotation, c.photo_id])
                    .map_err(|e| e.to_string())?;
            }
        }
        let now = Utc::now().to_rfc3339();
        tx.execute(
            "UPDATE rolls SET updated_at = ?1 WHERE id = ?2",
            params![now, roll_id],
        )
        .map_err(|e| e.to_string())?;
        tx.commit().map_err(|e| e.to_string())?;
    }

    Ok(AutoOrientResult {
        scanned: total,
        rotated_count: changes.len(),
        changes,
        failed_count: failures.len(),
        failures,
    })
}

#[tauri::command]
fn restore_roll_rotations(
    state: State<AppDb>,
    roll_id: String,
    items: Vec<RotationRestoreItem>,
) -> Result<(), String> {
    let mut conn = state.conn.lock().map_err(|e| e.to_string())?;
    let tx = conn.transaction().map_err(|e| e.to_string())?;
    {
        let mut stmt = tx
            .prepare("UPDATE photos SET rotation = ?1 WHERE id = ?2")
            .map_err(|e| e.to_string())?;
        for item in items {
            let norm = item.rotation.rem_euclid(360);
            stmt.execute(params![norm, item.photo_id])
                .map_err(|e| e.to_string())?;
        }
    }
    let now = Utc::now().to_rfc3339();
    tx.execute(
        "UPDATE rolls SET updated_at = ?1 WHERE id = ?2",
        params![now, roll_id],
    )
    .map_err(|e| e.to_string())?;
    tx.commit().map_err(|e| e.to_string())?;
    Ok(())
}

fn get_setting(conn: &Connection, key: &str) -> Option<String> {
    conn.query_row(
        "SELECT value FROM app_settings WHERE key = ?1",
        params![key],
        |row| row.get(0),
    )
    .optional()
    .ok()
    .flatten()
}

fn set_setting(conn: &Connection, key: &str, value: &str) -> Result<(), String> {
    conn.execute(
        "INSERT INTO app_settings (key, value) VALUES (?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![key, value],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CustomEmblemEntry {
    id: String,
    name: String,
    path: String,
}

#[tauri::command]
fn save_custom_emblem(
    app: AppHandle,
    state: State<AppDb>,
    name: String,
    png_base64: String,
) -> Result<CustomEmblemEntry, String> {
    let app_data_dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("定位数据目录失败: {e}"))?;
    let emblems_dir = app_data_dir.join("emblems");
    fs::create_dir_all(&emblems_dir).map_err(|e| format!("创建徽标目录失败: {e}"))?;

    let clean_b64 = png_base64
        .split_once(',')
        .map(|(_, rhs)| rhs)
        .unwrap_or(&png_base64);
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(clean_b64.trim())
        .map_err(|e| format!("解码徽标图像失败: {e}"))?;
    if bytes.len() > 8 * 1024 * 1024 {
        return Err("徽标文件超过 8MB 限制".to_string());
    }

    let id = Uuid::new_v4().to_string();
    let file_path = emblems_dir.join(format!("{id}.png"));
    fs::write(&file_path, bytes).map_err(|e| format!("写入徽标文件失败: {e}"))?;

    let entry = CustomEmblemEntry {
        id,
        name: name.trim().to_string(),
        path: file_path.to_string_lossy().to_string(),
    };

    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let mut list: Vec<CustomEmblemEntry> = get_setting(&conn, "custom_emblems")
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default();
    list.push(entry.clone());
    let json = serde_json::to_string(&list).map_err(|e| e.to_string())?;
    set_setting(&conn, "custom_emblems", &json)?;
    Ok(entry)
}

#[tauri::command]
fn list_custom_emblems(state: State<AppDb>) -> Result<Vec<CustomEmblemEntry>, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let list: Vec<CustomEmblemEntry> = get_setting(&conn, "custom_emblems")
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default();
    Ok(list
        .into_iter()
        .filter(|e| Path::new(&e.path).exists())
        .collect())
}

#[tauri::command]
fn delete_custom_emblem(state: State<AppDb>, id: String) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let list: Vec<CustomEmblemEntry> = get_setting(&conn, "custom_emblems")
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default();
    let mut kept = Vec::new();
    for item in list {
        if item.id == id {
            let _ = fs::remove_file(&item.path);
        } else {
            kept.push(item);
        }
    }
    let json = serde_json::to_string(&kept).map_err(|e| e.to_string())?;
    set_setting(&conn, "custom_emblems", &json)?;
    Ok(())
}

#[tauri::command]
fn get_export_templates(state: State<AppDb>) -> Result<String, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    Ok(get_setting(&conn, "export_templates").unwrap_or_else(|| "[]".to_string()))
}

#[tauri::command]
fn save_export_templates(state: State<AppDb>, templates_json: String) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    set_setting(&conn, "export_templates", &templates_json)?;
    Ok(())
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct CollectionSummary {
    id: String,
    name: String,
    is_system: bool,
    photo_count: i64,
    created_at: String,
}

#[tauri::command]
fn list_collections(state: State<AppDb>) -> Result<Vec<CollectionSummary>, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn
        .prepare(
            "SELECT c.id, c.name, c.is_system, c.created_at,
                    (SELECT COUNT(*) FROM collection_photos cp WHERE cp.collection_id = c.id)
             FROM collections c
             ORDER BY c.is_system DESC, c.sort_order ASC, c.created_at ASC",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |row| {
            Ok(CollectionSummary {
                id: row.get(0)?,
                name: row.get(1)?,
                is_system: row.get::<_, i64>(2)? != 0,
                created_at: row.get(3)?,
                photo_count: row.get(4)?,
            })
        })
        .map_err(|e| e.to_string())?;
    Ok(rows.filter_map(|r| r.ok()).collect())
}

#[tauri::command]
fn create_collection(state: State<AppDb>, name: String) -> Result<CollectionSummary, String> {
    let trimmed = name.trim();
    if trimmed.is_empty() {
        return Err("清单名称不能为空".to_string());
    }
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let id = Uuid::new_v4().to_string();
    let now = Utc::now().to_rfc3339();
    let next_order: i64 = conn
        .query_row("SELECT COALESCE(MAX(sort_order), 0) + 1 FROM collections", [], |r| r.get(0))
        .unwrap_or(1);
    conn.execute(
        "INSERT INTO collections (id, name, is_system, sort_order, created_at)
         VALUES (?1, ?2, 0, ?3, ?4)",
        params![id, trimmed, next_order, now],
    )
    .map_err(|e| e.to_string())?;
    Ok(CollectionSummary {
        id,
        name: trimmed.to_string(),
        is_system: false,
        photo_count: 0,
        created_at: now,
    })
}

#[tauri::command]
fn rename_collection(
    state: State<AppDb>,
    collection_id: String,
    name: String,
) -> Result<(), String> {
    let trimmed = name.trim();
    if trimmed.is_empty() {
        return Err("清单名称不能为空".to_string());
    }
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let is_sys: i64 = conn
        .query_row(
            "SELECT is_system FROM collections WHERE id = ?1",
            params![collection_id],
            |r| r.get(0),
        )
        .map_err(|e| format!("未找到清单: {e}"))?;
    if is_sys != 0 {
        return Err("系统默认清单不可重命名".to_string());
    }
    conn.execute(
        "UPDATE collections SET name = ?1 WHERE id = ?2",
        params![trimmed, collection_id],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn delete_collection(state: State<AppDb>, collection_id: String) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let is_sys: i64 = conn
        .query_row(
            "SELECT is_system FROM collections WHERE id = ?1",
            params![collection_id],
            |r| r.get(0),
        )
        .map_err(|e| format!("未找到清单: {e}"))?;
    if is_sys != 0 {
        return Err("系统默认清单不可删除".to_string());
    }
    conn.execute("DELETE FROM collections WHERE id = ?1", params![collection_id])
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn list_collection_photos(
    state: State<AppDb>,
    collection_id: String,
) -> Result<Vec<PhotoItem>, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn
        .prepare(
            "SELECT p.id, p.roll_id, p.file_path, p.file_name, p.file_ext, p.file_size,
                    p.pick_status, p.rating, p.rotation, COALESCE(p.edit_json, '{}')
             FROM collection_photos cp
             INNER JOIN photos p ON p.id = cp.photo_id
             WHERE cp.collection_id = ?1
             ORDER BY cp.added_at ASC",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map(params![collection_id], |row| {
            let id: String = row.get(0)?;
            let edit_json: String = row.get(9)?;
            let thumb_path = resolve_display_thumb(&state.cache_dir, &id, &edit_json);
            let preview = cached_file_path(&state.cache_dir, &id, CacheTier::Preview);
            Ok(PhotoItem {
                id,
                roll_id: row.get(1)?,
                file_path: row.get(2)?,
                file_name: row.get(3)?,
                file_ext: row.get(4)?,
                file_size: row.get(5)?,
                frame_index: 0,
                pick_status: row.get(6)?,
                rating: row.get(7)?,
                rotation: row.get(8)?,
                edit_json,
                thumb_path,
                preview_path: preview
                    .exists()
                    .then(|| preview.to_string_lossy().to_string()),
            })
        })
        .map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    for (idx, item) in rows.flatten().enumerate() {
        let mut p = item;
        p.frame_index = (idx + 1) as i64;
        out.push(p);
    }
    Ok(out)
}

#[tauri::command]
fn transfer_photos_to_collection(
    state: State<AppDb>,
    photo_ids: Vec<String>,
    target_collection_id: String,
    source_collection_id: Option<String>,
    mode: String,
) -> Result<usize, String> {
    if photo_ids.is_empty() {
        return Ok(0);
    }
    let mut conn = state.conn.lock().map_err(|e| e.to_string())?;
    let tx = conn.transaction().map_err(|e| e.to_string())?;
    let now = Utc::now().to_rfc3339();
    {
        let mut insert_stmt = tx
            .prepare(
                "INSERT OR IGNORE INTO collection_photos (collection_id, photo_id, added_at)
                 VALUES (?1, ?2, ?3)",
            )
            .map_err(|e| e.to_string())?;
        for pid in &photo_ids {
            insert_stmt
                .execute(params![target_collection_id, pid, now])
                .map_err(|e| e.to_string())?;
        }
    }
    if mode == "move" {
        if let Some(src_id) = source_collection_id {
            if src_id != target_collection_id {
                let mut del_stmt = tx
                    .prepare(
                        "DELETE FROM collection_photos WHERE collection_id = ?1 AND photo_id = ?2",
                    )
                    .map_err(|e| e.to_string())?;
                for pid in &photo_ids {
                    del_stmt
                        .execute(params![src_id, pid])
                        .map_err(|e| e.to_string())?;
                }
            }
        }
    }
    tx.commit().map_err(|e| e.to_string())?;
    Ok(photo_ids.len())
}

#[tauri::command]
fn remove_photos_from_collection(
    state: State<AppDb>,
    collection_id: String,
    photo_ids: Vec<String>,
) -> Result<(), String> {
    if photo_ids.is_empty() {
        return Ok(());
    }
    let mut conn = state.conn.lock().map_err(|e| e.to_string())?;
    let tx = conn.transaction().map_err(|e| e.to_string())?;
    {
        let mut del_stmt = tx
            .prepare("DELETE FROM collection_photos WHERE collection_id = ?1 AND photo_id = ?2")
            .map_err(|e| e.to_string())?;
        for pid in &photo_ids {
            del_stmt
                .execute(params![collection_id, pid])
                .map_err(|e| e.to_string())?;
        }
    }
    tx.commit().map_err(|e| e.to_string())?;
    Ok(())
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ContactSheetRequest {
    roll_id: String,
    photo_ids: Vec<String>,
    output_dir: String,
    file_name: String,
    format: String,
    layout_mode: String,
    columns: usize,
    paper_color: String,
    show_header: bool,
    show_frame_numbers: bool,
    canvas_width: u32,
    #[serde(default = "default_keep_film_ori")]
    keep_film_orientation: bool,
    #[serde(default = "default_keep_film_ori")]
    show_leader_and_canister: bool,
    #[serde(default = "default_badge_hex_cs")]
    film_badge_hex: String,
    #[serde(default)]
    rebate_spec: Option<watermark::FilmRebatePayload>,
}

fn default_keep_film_ori() -> bool {
    true
}

fn default_badge_hex_cs() -> String {
    "#E5A93B".to_string()
}

#[tauri::command]
async fn export_contact_sheet(
    app: AppHandle,
    request: ContactSheetRequest,
) -> Result<String, String> {
    if request.photo_ids.is_empty() {
        return Err("没有可拼图的照片".to_string());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppDb>();
        let (meta, jobs): (ExportRollMeta, Vec<ExportPhotoJob>) = {
            let conn = state.conn.lock().map_err(|e| e.to_string())?;
            if let Some(col_id) = request.roll_id.strip_prefix("col:") {
                let col_name: String = conn
                    .query_row(
                        "SELECT name FROM collections WHERE id = ?1",
                        params![col_id],
                        |row| row.get(0),
                    )
                    .unwrap_or_else(|_| "Contact Sheet".to_string());
                let meta = ExportRollMeta {
                    title: col_name,
                    film_stock: String::new(),
                    camera: String::new(),
                    lens: String::new(),
                    lab_name: String::new(),
                };
                let mut stmt = conn
                    .prepare(
                        "SELECT p.id, p.file_path, p.file_name, p.frame_index, p.rotation, COALESCE(p.edit_json, '{}')
                         FROM collection_photos cp
                         INNER JOIN photos p ON p.id = cp.photo_id
                         WHERE cp.collection_id = ?1
                         ORDER BY cp.added_at ASC",
                    )
                    .map_err(|e| e.to_string())?;
                let id_set: HashSet<String> = request.photo_ids.iter().cloned().collect();
                let rows = stmt
                    .query_map(params![col_id], |row| {
                        Ok((
                            row.get::<_, String>(0)?,
                            ExportPhotoJob {
                                file_path: row.get(1)?,
                                file_name: row.get(2)?,
                                frame_index: row.get(3)?,
                                rotation: row.get(4)?,
                                edit_json: row.get(5)?,
                            },
                        ))
                    })
                    .map_err(|e| e.to_string())?;
                let mut list = Vec::new();
                let mut idx = 1i64;
                for item in rows.flatten() {
                    if id_set.contains(&item.0) {
                        let mut job = item.1;
                        job.frame_index = idx;
                        idx += 1;
                        list.push(job);
                    }
                }
                (meta, list)
            } else {
                let meta = conn
                    .query_row(
                        "SELECT title, COALESCE(film_stock, ''), COALESCE(camera, ''),
                                COALESCE(lens, ''), COALESCE(lab_name, '')
                         FROM rolls WHERE id = ?1",
                        params![request.roll_id],
                        |row| {
                            Ok(ExportRollMeta {
                                title: row.get(0)?,
                                film_stock: row.get(1)?,
                                camera: row.get(2)?,
                                lens: row.get(3)?,
                                lab_name: row.get(4)?,
                            })
                        },
                    )
                    .map_err(|e| format!("读取胶卷信息失败: {e}"))?;
                let mut stmt = conn
                    .prepare(
                        "SELECT id, file_path, file_name, frame_index, rotation, COALESCE(edit_json, '{}')
                         FROM photos WHERE roll_id = ?1 ORDER BY frame_index ASC",
                    )
                    .map_err(|e| e.to_string())?;
                let id_set: HashSet<String> = request.photo_ids.iter().cloned().collect();
                let rows = stmt
                    .query_map(params![request.roll_id], |row| {
                        Ok((
                            row.get::<_, String>(0)?,
                            ExportPhotoJob {
                                file_path: row.get(1)?,
                                file_name: row.get(2)?,
                                frame_index: row.get(3)?,
                                rotation: row.get(4)?,
                                edit_json: row.get(5)?,
                            },
                        ))
                    })
                    .map_err(|e| e.to_string())?;
                let list = rows
                    .flatten()
                    .filter(|(id, _)| id_set.contains(id))
                    .map(|(_, job)| job)
                    .collect();
                (meta, list)
            }
        };

        let ext = if request.format.eq_ignore_ascii_case("png") {
            "png"
        } else {
            "jpg"
        };
        let trimmed = request.file_name.trim();
        let lower = trimmed.to_ascii_lowercase();
        let raw_stem = if lower.ends_with(".jpg") || lower.ends_with(".png") {
            &trimmed[..trimmed.len() - 4]
        } else if lower.ends_with(".jpeg") {
            &trimmed[..trimmed.len() - 5]
        } else {
            trimmed
        };
        let safe_stem = export::sanitize_stem(raw_stem);
        let final_name = if safe_stem.is_empty() || safe_stem == "photo" && raw_stem.trim().is_empty() {
            format!("ContactSheet.{ext}")
        } else {
            format!("{safe_stem}.{ext}")
        };
        let opts = ContactSheetOptions {
            output_path: PathBuf::from(&request.output_dir).join(final_name),
            format: request.format,
            layout_mode: request.layout_mode,
            columns: request.columns,
            paper_color: request.paper_color,
            show_header: request.show_header,
            show_frame_numbers: request.show_frame_numbers,
            canvas_width: request.canvas_width,
            keep_film_orientation: request.keep_film_orientation,
            show_leader_and_canister: request.show_leader_and_canister,
            film_badge_hex: request.film_badge_hex,
            rebate_spec: request.rebate_spec,
        };
        render_contact_sheet(jobs, meta, opts)
    })
    .await
    .map_err(|e| format!("印样拼图导出任务失败: {e}"))?
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct PaperLayoutRequest {
    output_dir: String,
    file_name: String,
    format: String,
    paper_w: u32,
    paper_h: u32,
    paper_color: String,
    slots: Vec<PaperPhotoSlot>,
    texts: Vec<PaperTextItem>,
}

#[tauri::command]
async fn export_paper_layout(
    state: State<'_, AppDb>,
    request: PaperLayoutRequest,
) -> Result<String, String> {
    let db_path = state.path.clone();
    tauri::async_runtime::spawn_blocking(move || -> Result<String, String> {
        let conn = Connection::open(&db_path).map_err(|e| e.to_string())?;
        let mut jobs_map = std::collections::HashMap::new();
        for slot in &request.slots {
            if jobs_map.contains_key(&slot.photo_id) {
                continue;
            }
            if let Ok(job) = conn.query_row(
                "SELECT file_path, file_name, frame_index, rotation, COALESCE(edit_json, '{}')
                 FROM photos WHERE id = ?1",
                params![slot.photo_id],
                |row| {
                    Ok(ExportPhotoJob {
                        file_path: row.get(0)?,
                        file_name: row.get(1)?,
                        frame_index: row.get(2)?,
                        rotation: row.get(3)?,
                        edit_json: row.get(4)?,
                    })
                },
            ) {
                jobs_map.insert(slot.photo_id.clone(), job);
            }
        }

        let ext = if request.format.eq_ignore_ascii_case("png") {
            "png"
        } else {
            "jpg"
        };
        let trimmed = request.file_name.trim();
        let lower = trimmed.to_ascii_lowercase();
        let raw_stem = if lower.ends_with(".jpg") || lower.ends_with(".png") {
            &trimmed[..trimmed.len() - 4]
        } else if lower.ends_with(".jpeg") {
            &trimmed[..trimmed.len() - 5]
        } else {
            trimmed
        };
        let safe_stem = export::sanitize_stem(raw_stem);
        let final_name = if safe_stem.is_empty() || safe_stem == "photo" && raw_stem.trim().is_empty() {
            format!("Layout.{ext}")
        } else {
            format!("{safe_stem}.{ext}")
        };
        let opts = PaperLayoutOptions {
            output_path: PathBuf::from(&request.output_dir).join(final_name),
            format: request.format,
            paper_w: request.paper_w,
            paper_h: request.paper_h,
            paper_color: request.paper_color,
            slots: request.slots,
            texts: request.texts,
        };
        render_paper_layout(jobs_map, opts)
    })
    .await
    .map_err(|e| format!("排版导出任务失败: {e}"))?
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct UpdateRollMetaInput {
    roll_id: String,
    title: String,
    film_stock: String,
    camera: String,
    lens: String,
    lab_name: String,
    scene_notes: String,
}

#[tauri::command]
fn update_roll_meta(state: State<AppDb>, input: UpdateRollMetaInput) -> Result<(), String> {
    let title = input.title.trim();
    if title.is_empty() {
        return Err("胶卷名称不能为空".to_string());
    }
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let now = Utc::now().to_rfc3339();
    conn.execute(
        "UPDATE rolls
         SET title = ?1, film_stock = ?2, camera = ?3, lens = ?4, lab_name = ?5, scene_notes = ?6, updated_at = ?7
         WHERE id = ?8",
        params![
            title,
            input.film_stock.trim(),
            input.camera.trim(),
            input.lens.trim(),
            input.lab_name.trim(),
            input.scene_notes.trim(),
            now,
            input.roll_id,
        ],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct QuickSortRequest {
    photo_ids: Vec<String>,
    subfolder_name: String,
    mode: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct QuickSortResult {
    processed: usize,
    skipped: usize,
    target_dirs: Vec<String>,
}

#[tauri::command]
async fn quick_sort_photos(
    state: State<'_, AppDb>,
    request: QuickSortRequest,
) -> Result<QuickSortResult, String> {
    let db_path = state.path.clone();
    tauri::async_runtime::spawn_blocking(move || -> Result<QuickSortResult, String> {
        let clean_sub: String = request
            .subfolder_name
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
        let clean_sub = clean_sub.trim_matches(|c| c == '.' || c == ' ').to_string();
        if clean_sub.is_empty() {
            return Err("子文件夹名称不能为空".to_string());
        }
        if request.photo_ids.is_empty() {
            return Err("当前范围没有可分拣的照片".to_string());
        }
        let is_move = request.mode.eq_ignore_ascii_case("move");

        let conn = Connection::open(&db_path).map_err(|e| e.to_string())?;
        let mut records: Vec<(String, String, String)> = Vec::new();
        {
            let mut stmt = conn
                .prepare("SELECT id, file_path, file_name FROM photos WHERE id = ?1")
                .map_err(|e| e.to_string())?;
            for pid in &request.photo_ids {
                if let Ok(row) = stmt.query_row(params![pid], |r| {
                    Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, String>(2)?))
                }) {
                    records.push(row);
                }
            }
        }

        let mut processed = 0usize;
        let mut skipped = 0usize;
        let mut target_dirs_set: BTreeSet<String> = BTreeSet::new();

        for (pid, src_str, fname) in records {
            let src = PathBuf::from(&src_str);
            if !src.is_file() {
                skipped += 1;
                continue;
            }
            let Some(parent) = src.parent() else {
                skipped += 1;
                continue;
            };
            if parent
                .file_name()
                .and_then(|s| s.to_str())
                .map(|s| s.eq_ignore_ascii_case(&clean_sub))
                .unwrap_or(false)
            {
                skipped += 1;
                continue;
            }

            let target_dir = parent.join(&clean_sub);
            fs::create_dir_all(&target_dir)
                .map_err(|e| format!("创建子文件夹 {} 失败: {e}", target_dir.display()))?;
            target_dirs_set.insert(target_dir.to_string_lossy().to_string());

            let mut dst = target_dir.join(&fname);
            if dst.exists() {
                let stem = Path::new(&fname)
                    .file_stem()
                    .and_then(|s| s.to_str())
                    .unwrap_or("photo");
                let ext = Path::new(&fname)
                    .extension()
                    .and_then(|s| s.to_str())
                    .unwrap_or("");
                let mut suffix = 2u32;
                loop {
                    let cand_name = if ext.is_empty() {
                        format!("{stem}_{suffix}")
                    } else {
                        format!("{stem}_{suffix}.{ext}")
                    };
                    let cand = target_dir.join(cand_name);
                    if !cand.exists() {
                        dst = cand;
                        break;
                    }
                    suffix += 1;
                }
            }

            let src_len = fs::metadata(&src).map(|m| m.len()).unwrap_or(0);
            let copied = fs::copy(&src, &dst)
                .map_err(|e| format!("复制 {} 失败: {e}", fname))?;
            if copied != src_len {
                let _ = fs::remove_file(&dst);
                return Err(format!("文件 {} 字节校验不一致，已中止操作以保护原片", fname));
            }

            if is_move {
                fs::remove_file(&src)
                    .map_err(|e| format!("移动后清理原路径 {} 失败: {e}", fname))?;
                let new_path_str = dst.to_string_lossy().to_string();
                conn.execute(
                    "UPDATE photos SET file_path = ?1 WHERE id = ?2",
                    params![new_path_str, pid],
                )
                .map_err(|e| format!("更新数据库路径失败: {e}"))?;
            }
            processed += 1;
        }

        Ok(QuickSortResult {
            processed,
            skipped,
            target_dirs: target_dirs_set.into_iter().collect(),
        })
    })
    .await
    .map_err(|e| format!("快速分拣任务失败: {e}"))?
}

#[tauri::command]
fn delete_roll(state: State<AppDb>, roll_id: String) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    conn.execute("DELETE FROM rolls WHERE id = ?1", params![roll_id])
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct MissingFolderInfo {
    folder_path: String,
    missing_count: usize,
    total_count: usize,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct RelocateFolderResult {
    updated_count: usize,
    still_missing: usize,
}

fn normalize_dir_key(path: &str) -> String {
    let trimmed = path.replace('\\', "/").trim_end_matches('/').to_string();
    #[cfg(target_os = "windows")]
    {
        trimmed.to_ascii_lowercase()
    }
    #[cfg(not(target_os = "windows"))]
    {
        trimmed
    }
}

#[tauri::command]
fn check_roll_missing_folders(
    db: State<'_, AppDb>,
    roll_id: String,
) -> Result<Vec<MissingFolderInfo>, String> {
    let conn = db.conn.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn
        .prepare("SELECT file_path FROM photos WHERE roll_id = ?1")
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map(params![roll_id], |row| row.get::<_, String>(0))
        .map_err(|e| e.to_string())?;

    let mut groups: std::collections::BTreeMap<String, (String, usize, usize)> =
        std::collections::BTreeMap::new();

    for r in rows {
        let fp = r.map_err(|e| e.to_string())?;
        let p = Path::new(&fp);
        let parent_str = match p.parent() {
            Some(dir) => dir.to_string_lossy().to_string(),
            None => continue,
        };
        let key = normalize_dir_key(&parent_str);
        let missing = if p.exists() { 0 } else { 1 };
        let entry = groups.entry(key).or_insert((parent_str, 0, 0));
        entry.1 += missing;
        entry.2 += 1;
    }

    let mut result: Vec<MissingFolderInfo> = groups
        .into_values()
        .filter(|(_, missing_count, _)| *missing_count > 0)
        .map(|(folder_path, missing_count, total_count)| MissingFolderInfo {
            folder_path,
            missing_count,
            total_count,
        })
        .collect();
    result.sort_by_key(|a| a.folder_path.to_lowercase());
    Ok(result)
}

#[tauri::command]
fn relocate_roll_folder(
    db: State<'_, AppDb>,
    roll_id: String,
    old_folder: String,
    new_folder: String,
) -> Result<RelocateFolderResult, String> {
    let new_dir = Path::new(&new_folder);
    if !new_dir.exists() || !new_dir.is_dir() {
        return Err("所选新位置不存在或不是文件夹".to_string());
    }

    let old_key = normalize_dir_key(&old_folder);
    let mut conn = db.conn.lock().map_err(|e| e.to_string())?;
    let tx = conn.transaction().map_err(|e| e.to_string())?;

    let roll_folder: Option<String> = tx
        .query_row(
            "SELECT folder_path FROM rolls WHERE id = ?1",
            params![roll_id],
            |row| row.get(0),
        )
        .optional()
        .map_err(|e| e.to_string())?
        .flatten();

    if let Some(rf) = roll_folder {
        if normalize_dir_key(&rf) == old_key {
            tx.execute(
                "UPDATE rolls SET folder_path = ?1, updated_at = ?2 WHERE id = ?3",
                params![new_folder, Utc::now().to_rfc3339(), roll_id],
            )
            .map_err(|e| e.to_string())?;
        }
    }

    let photo_rows: Vec<(String, String, String)> = {
        let mut stmt = tx
            .prepare("SELECT id, file_path, file_name FROM photos WHERE roll_id = ?1")
            .map_err(|e| e.to_string())?;
        let mapped = stmt
            .query_map(params![roll_id], |row| {
                Ok((row.get(0)?, row.get(1)?, row.get(2)?))
            })
            .map_err(|e| e.to_string())?;
        mapped.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())?
    };

    let mut updated_count = 0usize;
    let mut still_missing = 0usize;

    for (photo_id, file_path, file_name) in photo_rows {
        let parent_str = match Path::new(&file_path).parent() {
            Some(dir) => dir.to_string_lossy().to_string(),
            None => continue,
        };
        if normalize_dir_key(&parent_str) != old_key {
            continue;
        }
        let candidate = new_dir.join(&file_name);
        if candidate.exists() {
            let new_path = candidate.to_string_lossy().to_string();
            tx.execute(
                "UPDATE photos SET file_path = ?1 WHERE id = ?2",
                params![new_path, photo_id],
            )
            .map_err(|e| e.to_string())?;
            updated_count += 1;
        } else {
            still_missing += 1;
        }
    }

    tx.commit().map_err(|e| e.to_string())?;
    Ok(RelocateFolderResult {
        updated_count,
        still_missing,
    })
}

#[tauri::command]
fn analyze_negative_mask(
    state: State<'_, AppDb>,
    photo_id: String,
    base_rgb: Option<[f64; 3]>,
) -> Result<negative::NegativeAnalysis, String> {
    let file_path: String = {
        let conn = state.conn.lock().map_err(|e| e.to_string())?;
        conn.query_row(
            "SELECT file_path FROM photos WHERE id = ?1",
            params![photo_id],
            |row| row.get(0),
        )
        .map_err(|e| format!("未找到照片记录: {e}"))?
    };
    negative::analyze_negative_scan(Path::new(&file_path), base_rgb)
}

#[tauri::command]
fn sample_negative_base_at(
    state: State<'_, AppDb>,
    photo_id: String,
    nx: f64,
    ny: f64,
    rotation: i64,
) -> Result<negative::NegativeAnalysis, String> {
    let file_path: String = {
        let conn = state.conn.lock().map_err(|e| e.to_string())?;
        conn.query_row(
            "SELECT file_path FROM photos WHERE id = ?1",
            params![photo_id],
            |row| row.get(0),
        )
        .map_err(|e| format!("未找到照片记录: {e}"))?
    };
    let path = Path::new(&file_path);
    let base_rgb = negative::sample_base_at_normalized(path, nx, ny, rotation)?;
    negative::analyze_negative_scan(path, Some(base_rgb))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct DroppedPathsResult {
    folders: Vec<String>,
    images: Vec<String>,
}

#[tauri::command]
fn classify_dropped_paths(paths: Vec<String>) -> DroppedPathsResult {
    let mut folders = Vec::new();
    let mut images = Vec::new();

    for raw in paths {
        let p = PathBuf::from(&raw);
        if p.is_dir() {
            folders.push(raw);
        } else if p.is_file() {
            if let Some(ext) = p.extension().and_then(|s| s.to_str()) {
                if library::is_supported_ext(&ext.to_ascii_uppercase()) {
                    images.push(raw);
                }
            }
        }
    }

    DroppedPathsResult { folders, images }
}

#[tauri::command]
fn reveal_in_explorer(path: String) -> Result<(), String> {
    let target = PathBuf::from(&path);
    if !target.exists() {
        return Err(format!("路径不存在：{path}"));
    }

    #[cfg(target_os = "windows")]
    {
        let win_path = path.replace('/', "\\");
        let mut cmd = std::process::Command::new("explorer");
        if target.is_file() {
            cmd.arg("/select,").arg(&win_path);
        } else {
            cmd.arg(&win_path);
        }
        cmd.spawn()
            .map_err(|e| format!("打开资源管理器失败：{e}"))?;
        Ok(())
    }

    #[cfg(target_os = "macos")]
    {
        let mut cmd = std::process::Command::new("open");
        if target.is_file() {
            cmd.arg("-R").arg(&target);
        } else {
            cmd.arg(&target);
        }
        cmd.spawn().map_err(|e| format!("打开访达失败：{e}"))?;
        return Ok(());
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    {
        let open_target = if target.is_file() {
            target.parent().unwrap_or(&target)
        } else {
            &target
        };
        std::process::Command::new("xdg-open")
            .arg(open_target)
            .spawn()
            .map_err(|e| format!("打开文件管理器失败：{e}"))?;
        return Ok(());
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let app_data_dir = app
                .path()
                .app_data_dir()
                .map_err(|e| Box::new(e) as Box<dyn std::error::Error>)?;
            let (conn, db_path, cache_dir) = init_database(&app_data_dir).map_err(|e| {
                Box::new(std::io::Error::other(e)) as Box<dyn std::error::Error>
            })?;
            app.manage(AppDb {
                conn: Mutex::new(conn),
                path: db_path,
                cache_dir,
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            ping_core,
            get_library_config,
            set_library_root,
            list_rolls,
            create_roll,
            inspect_folders_batch,
            import_folder_to_roll,
            import_folders_batch,
            append_folders_to_roll,
            open_temp_photos,
            warm_roll_cache,
            list_roll_photos,
            get_photo_cached_path,
            update_photo_culling,
            update_photo_edit,
            update_roll_status,
            export_roll_photos,
            get_photo_histogram_sample,
            compute_auto_enhance,
            sync_color_to_roll,
            auto_orient_roll,
            restore_roll_rotations,
            save_custom_emblem,
            list_custom_emblems,
            delete_custom_emblem,
            get_export_templates,
            save_export_templates,
            list_collections,
            create_collection,
            rename_collection,
            delete_collection,
            list_collection_photos,
            transfer_photos_to_collection,
            remove_photos_from_collection,
            export_contact_sheet,
            export_paper_layout,
            quick_sort_photos,
            update_roll_meta,
            delete_roll,
            classify_dropped_paths,
            reveal_in_explorer,
            check_roll_missing_folders,
            relocate_roll_folder,
            analyze_negative_mask,
            sample_negative_base_at
        ])
        .run(tauri::generate_context!())
        .expect("error while running Flimini");
}
