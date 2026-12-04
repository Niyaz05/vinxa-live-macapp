use std::time::Duration;
use tauri::{AppHandle, Emitter};

use crate::models::TranscriptSegment;

const MOCK_CONVERSATION: [(&str, &str); 5] = [
    (
        "Speaker 1 (Client)",
        "Hi, thanks for joining today. We want to streamline our client onboarding workflow.",
    ),
    (
        "Speaker 2 (Consultant)",
        "Happy to help! Where are you seeing the biggest manual bottlenecks right now?",
    ),
    (
        "Speaker 1 (Client)",
        "Mostly in document verification and copying intake notes into our CRM.",
    ),
    (
        "Speaker 2 (Consultant)",
        "Got it. We can automate that handoff and cut manual review time significantly.",
    ),
    (
        "Speaker 1 (Client)",
        "That sounds great. What would the timeline look like for a Phase 1 rollout?",
    ),
];

/// Simulates a live transcription capture pipeline by emitting 5 mock
/// `transcript-segment` events spaced 2 seconds apart.
#[tauri::command]
pub fn start_mock_capture(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        for (idx, (speaker, text)) in MOCK_CONVERSATION.iter().enumerate() {
            tokio::time::sleep(Duration::from_secs(2)).await;

            let start_ms = (idx as u64) * 2000;
            let segment = TranscriptSegment {
                speaker: (*speaker).to_string(),
                text: (*text).to_string(),
                start_ms,
                end_ms: start_ms + 2000,
            };

            if let Err(err) = app.emit("transcript-segment", segment) {
                eprintln!("Failed to emit transcript-segment: {err}");
            }
        }

        if let Err(err) = app.emit("mock-capture-finished", ()) {
            eprintln!("Failed to emit mock-capture-finished: {err}");
        }
    });
}
