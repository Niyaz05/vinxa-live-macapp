//! Local Whisper model resolution, caching, and rolling-window worker.
pub mod worker;

use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Manager};
use whisper_rs::{WhisperContext, WhisperContextParameters};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ModelStatus {
    pub model_size: String,
    pub file_name: String,
    pub available: bool,
    pub path: String,
    pub download_command: String,
}

pub struct CachedModel {
    pub path: PathBuf,
    pub ctx: Arc<WhisperContext>,
}

pub fn normalize_model_size(size: Option<&str>) -> &'static str {
    match size.map(str::trim).map(str::to_lowercase).as_deref() {
        Some("small") => "small",
        _ => "base",
    }
}

pub fn model_filename(size: &str) -> &'static str {
    match size {
        "small" => "ggml-small.bin",
        _ => "ggml-base.bin",
    }
}

pub fn resolve_model_status(app: &AppHandle, requested_size: Option<&str>) -> ModelStatus {
    let size = normalize_model_size(requested_size).to_string();
    let file_name = model_filename(&size).to_string();
    let download_command = format!("./scripts/download-model.sh {size}");

    let primary_dir = app
        .path()
        .app_data_dir()
        .unwrap_or_else(|_| PathBuf::from("."))
        .join("models");
    let primary_path = primary_dir.join(&file_name);

    let mut candidates = vec![primary_path.clone()];
    candidates.push(PathBuf::from("models").join(&file_name));
    candidates.push(PathBuf::from("../models").join(&file_name));
    if let Ok(home) = std::env::var("HOME") {
        candidates.push(PathBuf::from(home).join("models").join(&file_name));
    }

    if let Some(found) = candidates.into_iter().find(|p| p.is_file()) {
        return ModelStatus {
            model_size: size,
            file_name,
            available: true,
            path: found.to_string_lossy().to_string(),
            download_command,
        };
    }

    ModelStatus {
        model_size: size,
        file_name,
        available: false,
        path: primary_path.to_string_lossy().to_string(),
        download_command,
    }
}

pub fn load_or_get_cached_model(
    cache: &Mutex<Option<CachedModel>>,
    model_path: &Path,
) -> Result<Arc<WhisperContext>, String> {
    {
        let guard = cache
            .lock()
            .map_err(|_| "Model cache lock poisoned".to_string())?;
        if let Some(cached) = guard.as_ref() {
            if cached.path == model_path {
                return Ok(Arc::clone(&cached.ctx));
            }
        }
    }

    let path_str = model_path
        .to_str()
        .ok_or_else(|| "Model path contains invalid UTF-8".to_string())?;
    let mut ctx_params = WhisperContextParameters::default();
    ctx_params.use_gpu(cfg!(all(target_os = "macos", target_arch = "aarch64")));

    let ctx = WhisperContext::new_with_params(path_str, ctx_params)
        .map_err(|e| format!("Failed to load Whisper model at {path_str}: {e}"))?;
    let arc = Arc::new(ctx);

    let mut guard = cache
        .lock()
        .map_err(|_| "Model cache lock poisoned".to_string())?;
    *guard = Some(CachedModel {
        path: model_path.to_path_buf(),
        ctx: Arc::clone(&arc),
    });

    Ok(arc)
}
