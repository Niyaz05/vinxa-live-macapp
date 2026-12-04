import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { formatMs, useTranscript } from "../hooks/useTranscript";
import type { ShortcutStatus } from "../types/transcript";
import "./Overlay.css";

function Overlay() {
  const { segments, partial, stateEvent } = useTranscript();
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [autoScroll, setAutoScroll] = useState(true);
  const [shortcuts, setShortcuts] = useState<ShortcutStatus[]>([]);

  useEffect(() => {
    invoke<ShortcutStatus[]>("get_shortcut_statuses")
      .then(setShortcuts)
      .catch(() => {});
  }, []);

  function handleScroll() {
    const el = scrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setAutoScroll(distanceFromBottom < 36);
  }

  useEffect(() => {
    if (autoScroll && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [segments, partial, autoScroll]);

  async function handleClose() {
    try {
      await getCurrentWebviewWindow().hide();
    } catch {
      // Ignore outside Tauri runtime
    }
  }

  const phase = stateEvent.state;
  const isListening = phase === "listening";
  const isPaused = phase === "paused";
  const isStopping = phase === "stopping";

  function shortcutHint(id: string, fallback: string): string {
    return shortcuts.find((s) => s.id === id)?.display ?? fallback;
  }

  return (
    <div className="overlay-container">
      <header className="overlay-header" data-tauri-drag-region>
        <div className="overlay-title-group" data-tauri-drag-region>
          <span
            className={`overlay-dot ${isListening ? "live" : isPaused ? "paused" : ""}`}
            aria-hidden="true"
          />
          <span className="overlay-title" data-tauri-drag-region>
            Live Transcript
          </span>
          {isPaused && <span className="overlay-paused-badge">Paused</span>}
        </div>

        <div className="overlay-controls">
          <button
            type="button"
            className="overlay-ctrl-btn primary"
            onClick={() => invoke("start_transcription").catch(() => {})}
            disabled={phase !== "idle"}
            title={`Start (${shortcutHint("start_transcription", "⌥⌘S")})`}
          >
            Start
          </button>
          <button
            type="button"
            className="overlay-ctrl-btn"
            onClick={() =>
              invoke(
                isPaused ? "resume_transcription" : "pause_transcription",
              ).catch(() => {})
            }
            disabled={!isListening && !isPaused}
            title={`${isPaused ? "Resume" : "Pause"} (${shortcutHint("toggle_pause", "⌥⌘P")})`}
          >
            {isPaused ? "Resume" : "Pause"}
          </button>
          <button
            type="button"
            className="overlay-ctrl-btn danger"
            onClick={() => invoke("stop_transcription").catch(() => {})}
            disabled={!isListening && !isPaused}
            title={`Stop (${shortcutHint("stop_transcription", "⌥⌘X")})`}
          >
            {isStopping ? "..." : "Stop"}
          </button>
          <button
            type="button"
            className="overlay-close-btn"
            onClick={handleClose}
            aria-label="Hide live transcript overlay"
          >
            Close
          </button>
        </div>
      </header>

      <div
        className="overlay-transcript"
        ref={scrollRef}
        onScroll={handleScroll}
        aria-live="polite"
      >
        {segments.length === 0 && !partial ? (
          <p className="overlay-empty">
            {isListening
              ? "Listening... speak into your microphone."
              : isPaused
                ? "Paused — press Resume or ⌥⌘P to continue."
                : "Press Start or ⌥⌘S to begin transcribing."}
          </p>
        ) : (
          <>
            {segments.map((segment, index) => {
              const isMe = segment.speaker === "Me";
              return (
                <div
                  key={`${segment.start_ms}-${index}`}
                  className="overlay-segment"
                >
                  <div className="overlay-meta">
                    <span
                      className={`overlay-speaker ${isMe ? "me" : "other"}`}
                    >
                      {segment.speaker}
                    </span>
                    <span className="overlay-time">
                      {formatMs(segment.start_ms)}
                    </span>
                    {segment.language && (
                      <span className="overlay-lang">
                        {segment.language.toUpperCase()}
                      </span>
                    )}
                  </div>
                  <p className="overlay-text">{segment.text}</p>
                </div>
              );
            })}

            {partial && (
              <div className="overlay-segment partial">
                <div className="overlay-meta">
                  <span className="overlay-speaker me">{partial.speaker}</span>
                  <span className="overlay-time">
                    {formatMs(partial.start_ms)}
                  </span>
                  {partial.language && (
                    <span className="overlay-lang">
                      {partial.language.toUpperCase()}
                    </span>
                  )}
                </div>
                <p className="overlay-text partial-text">{partial.text}</p>
              </div>
            )}
          </>
        )}
      </div>

      {!autoScroll && (
        <button
          type="button"
          className="overlay-jump-btn"
          onClick={() => {
            setAutoScroll(true);
            if (scrollRef.current) {
              scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
            }
          }}
        >
          Jump to latest
        </button>
      )}
    </div>
  );
}

export default Overlay;
