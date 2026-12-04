//! Background Whisper rolling-window transcription worker.
use crate::audio::{AudioSource, TARGET_SAMPLE_RATE};
use crate::commands::DbState;
use crate::models::TranscriptSegment;
use crate::storage::Storage;
use serde::Serialize;
use std::collections::VecDeque;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{Receiver, RecvTimeoutError};
use std::sync::Arc;
use std::thread::JoinHandle;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};
use whisper_rs::{FullParams, SamplingStrategy, WhisperContext};

const VAD_RMS_THRESHOLD: f32 = 0.012;
const PREROLL_SAMPLES: usize = (TARGET_SAMPLE_RATE as usize) * 300 / 1000; // 300 ms
const MIN_INFER_SAMPLES: usize = (TARGET_SAMPLE_RATE as usize) * 500 / 1000; // 500 ms
const PARTIAL_STEP_SAMPLES: usize = (TARGET_SAMPLE_RATE as usize) * 600 / 1000; // 600 ms
const PAUSE_SILENCE_MS: usize = 700;
const MAX_UTTERANCE_SAMPLES: usize = (TARGET_SAMPLE_RATE as usize) * 15; // 15 s cap
const LEVEL_EMIT_INTERVAL: Duration = Duration::from_millis(80);

#[derive(Debug, Clone, Serialize)]
pub struct TranscriptionStatusPayload {
    pub state: String,
    pub message: Option<String>,
}

pub struct WorkerParams {
    pub app: AppHandle,
    pub ctx: Arc<WhisperContext>,
    pub rx: Receiver<Vec<f32>>,
    pub source: Box<dyn AudioSource>,
    pub session_id: i64,
    pub language: Option<String>,
    pub stop_flag: Arc<AtomicBool>,
    pub session_started: Instant,
}

pub fn emit_status(app: &AppHandle, state: &str, message: Option<String>) {
    let _ = app.emit(
        "transcription-status",
        TranscriptionStatusPayload {
            state: state.to_string(),
            message,
        },
    );
}

pub fn spawn_worker(params: WorkerParams) -> Result<JoinHandle<()>, String> {
    std::thread::Builder::new()
        .name("vinxa-whisper-worker".into())
        .spawn(move || run_worker(params))
        .map_err(|e| format!("Failed to spawn Whisper worker thread: {e}"))
}

fn run_worker(mut params: WorkerParams) {
    emit_status(&params.app, "listening", None);

    let mut state = match params.ctx.create_state() {
        Ok(s) => s,
        Err(err) => {
            emit_status(
                &params.app,
                "error",
                Some(format!("Failed to initialize Whisper state: {err}")),
            );
            let _ = params.source.stop();
            return;
        }
    };

    let mut preroll: VecDeque<f32> = VecDeque::with_capacity(PREROLL_SAMPLES + 2048);
    let mut utterance: Vec<f32> = Vec::new();
    let mut speaking = false;
    let mut utterance_start_ms: i64 = 0;
    let mut silence_samples: usize = 0;
    let mut samples_since_partial: usize = 0;
    let mut last_level_emit = Instant::now();
    let pause_silence_samples = (TARGET_SAMPLE_RATE as usize) * PAUSE_SILENCE_MS / 1000;

    loop {
        if params.stop_flag.load(Ordering::Relaxed) {
            break;
        }

        match params.rx.recv_timeout(Duration::from_millis(60)) {
            Ok(chunk) => {
                if chunk.is_empty() {
                    continue;
                }

                let rms = compute_rms(&chunk);
                if last_level_emit.elapsed() >= LEVEL_EMIT_INTERVAL {
                    let meter = (rms * 10.0).clamp(0.0, 1.0);
                    let _ = params.app.emit("audio-level", meter);
                    last_level_emit = Instant::now();
                }

                let is_speech = rms >= VAD_RMS_THRESHOLD;

                if !speaking {
                    push_preroll(&mut preroll, &chunk);
                    if is_speech {
                        speaking = true;
                        silence_samples = 0;
                        samples_since_partial = 0;
                        let now_ms = params.session_started.elapsed().as_millis() as i64;
                        let preroll_ms =
                            (preroll.len() as i64 * 1000) / (TARGET_SAMPLE_RATE as i64);
                        utterance_start_ms = (now_ms - preroll_ms).max(0);
                        utterance.clear();
                        utterance.extend(preroll.iter().copied());
                        preroll.clear();
                    }
                    continue;
                }

                // Currently inside an utterance.
                utterance.extend_from_slice(&chunk);
                samples_since_partial += chunk.len();

                if is_speech {
                    silence_samples = 0;
                } else {
                    silence_samples += chunk.len();
                }

                let reached_pause = silence_samples >= pause_silence_samples;
                let reached_cap = utterance.len() >= MAX_UTTERANCE_SAMPLES;

                if reached_pause || reached_cap {
                    let end_ms = params.session_started.elapsed().as_millis() as i64;
                    let keep_len = if reached_pause {
                        let trim_tail = silence_samples.saturating_sub(TARGET_SAMPLE_RATE as usize / 5);
                        utterance.len().saturating_sub(trim_tail)
                    } else {
                        utterance.len()
                    };

                    if keep_len >= MIN_INFER_SAMPLES {
                        if let Some(seg) = infer_segment(
                            &mut state,
                            &utterance[..keep_len],
                            params.language.as_deref(),
                            utterance_start_ms,
                            end_ms.max(utterance_start_ms + 100),
                        ) {
                            save_and_emit_final(&params.app, params.session_id, seg);
                        }
                    }

                    utterance.clear();
                    speaking = false;
                    silence_samples = 0;
                    samples_since_partial = 0;
                } else if utterance.len() >= MIN_INFER_SAMPLES
                    && samples_since_partial >= PARTIAL_STEP_SAMPLES
                {
                    samples_since_partial = 0;
                    let end_ms = params.session_started.elapsed().as_millis() as i64;
                    if let Some(partial) = infer_segment(
                        &mut state,
                        &utterance,
                        params.language.as_deref(),
                        utterance_start_ms,
                        end_ms.max(utterance_start_ms + 100),
                    ) {
                        let _ = params.app.emit("transcript-partial", partial);
                    }
                }
            }
            Err(RecvTimeoutError::Timeout) => {}
            Err(RecvTimeoutError::Disconnected) => break,
        }
    }

    // Stop audio capture first and drain any remaining buffered speech.
    let _ = params.source.stop();
    while let Ok(chunk) = params.rx.try_recv() {
        if speaking {
            utterance.extend_from_slice(&chunk);
        }
    }

    if speaking && utterance.len() >= MIN_INFER_SAMPLES {
        let end_ms = params.session_started.elapsed().as_millis() as i64;
        if let Some(seg) = infer_segment(
            &mut state,
            &utterance,
            params.language.as_deref(),
            utterance_start_ms,
            end_ms.max(utterance_start_ms + 100),
        ) {
            save_and_emit_final(&params.app, params.session_id, seg);
        }
    }

    let _ = params.app.emit("audio-level", 0.0_f32);
    emit_status(&params.app, "idle", None);
}

fn push_preroll(preroll: &mut VecDeque<f32>, chunk: &[f32]) {
    for &sample in chunk {
        if preroll.len() >= PREROLL_SAMPLES {
            preroll.pop_front();
        }
        preroll.push_back(sample);
    }
}

fn compute_rms(samples: &[f32]) -> f32 {
    if samples.is_empty() {
        return 0.0;
    }
    let sum_sq: f32 = samples.iter().map(|&s| s * s).sum();
    (sum_sq / (samples.len() as f32)).sqrt()
}

fn infer_segment(
    state: &mut whisper_rs::WhisperState,
    audio: &[f32],
    language: Option<&str>,
    start_ms: i64,
    end_ms: i64,
) -> Option<TranscriptSegment> {
    let mut full_params = FullParams::new(SamplingStrategy::Greedy { best_of: 1 });
    full_params.set_print_special(false);
    full_params.set_print_progress(false);
    full_params.set_print_realtime(false);
    full_params.set_print_timestamps(false);
    full_params.set_no_context(true);
    full_params.set_suppress_blank(true);
    full_params.set_suppress_nst(true);

    let threads = std::thread::available_parallelism()
        .map(|n| n.get().min(6) as i32)
        .unwrap_or(4);
    full_params.set_n_threads(threads);

    match language.map(str::trim).filter(|l| !l.is_empty() && *l != "auto") {
        Some(lang) => full_params.set_language(Some(lang)),
        None => full_params.set_language(None),
    }

    if state.full(full_params, audio).is_err() {
        return None;
    }

    let mut text = String::new();
    for segment in state.as_iter() {
        if let Ok(s) = segment.to_str_lossy() {
            let trimmed = s.trim();
            if !trimmed.is_empty() {
                if !text.is_empty() {
                    text.push(' ');
                }
                text.push_str(trimmed);
            }
        }
    }

    let cleaned = clean_whisper_text(&text)?;
    let lang_id = state.full_lang_id_from_state();
    let detected_lang = whisper_rs::get_lang_str(lang_id).map(|s| s.to_string());

    Some(TranscriptSegment {
        speaker: "Me".to_string(),
        language: detected_lang,
        text: cleaned,
        start_ms,
        end_ms,
    })
}

fn clean_whisper_text(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }
    let lower = trimmed.to_lowercase();
    if lower == "[blank_audio]"
        || lower == "(blank audio)"
        || lower == "[silence]"
        || lower == "[music]"
        || lower == "(music)"
        || (trimmed.starts_with('[') && trimmed.ends_with(']') && trimmed.len() < 32)
        || (trimmed.starts_with('(') && trimmed.ends_with(')') && trimmed.len() < 32)
    {
        return None;
    }
    Some(trimmed.to_string())
}

fn save_and_emit_final(app: &AppHandle, session_id: i64, segment: TranscriptSegment) {
    if let Some(db) = app.try_state::<DbState>() {
        if let Ok(guard) = db.0.lock() {
            if let Ok(storage) = guard.as_ref() {
                if let Err(err) = storage.save_segment(session_id, &segment) {
                    eprintln!("Failed to save transcript segment: {err}");
                }
            }
        }
    }
    let _ = app.emit("transcript-segment", segment);
}
