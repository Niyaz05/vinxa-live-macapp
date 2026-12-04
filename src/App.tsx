import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import "./App.css";

function App() {
  const [isRecording, setIsRecording] = useState(false);
  const [segmentCount, setSegmentCount] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;
    const unlisteners: Array<() => void> = [];

    Promise.all([
      listen("transcript-segment", () => {
        if (isMounted) {
          setSegmentCount((prev) => prev + 1);
        }
      }),
      listen("mock-capture-finished", () => {
        if (isMounted) {
          setIsRecording(false);
        }
      }),
    ]).then((fns) => {
      if (isMounted) {
        unlisteners.push(...fns);
      } else {
        fns.forEach((fn) => fn());
      }
    });

    return () => {
      isMounted = false;
      unlisteners.forEach((fn) => fn());
    };
  }, []);

  async function handleStartMockRecording() {
    if (isRecording) return;
    setErrorMsg(null);
    setSegmentCount(0);
    setIsRecording(true);

    try {
      await invoke("start_mock_capture");
    } catch (err) {
      setIsRecording(false);
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  }

  return (
    <main className="dashboard">
      <header className="dashboard-header">
        <div>
          <h1>Vinxa Live</h1>
          <p className="subtitle">Phase 1 · UI Shell &amp; Mock Pipeline</p>
        </div>

        <div className={`status-badge ${isRecording ? "active" : ""}`}>
          <span className={`status-dot ${isRecording ? "pulsing" : ""}`} />
          <span>{isRecording ? "Mock Recording Active" : "Idle"}</span>
        </div>
      </header>

      <section className="control-card">
        <h2>Mock Transcription Pipeline</h2>
        <p className="card-description">
          Emits 5 alternating speaker segments every 2 seconds to the live
          transcript overlay.
        </p>

        <button
          type="button"
          className="record-button"
          onClick={handleStartMockRecording}
          disabled={isRecording}
        >
          {isRecording ? "Recording Mock Stream..." : "Start Mock Recording"}
        </button>

        {isRecording && (
          <p className="progress-note">
            Streaming segments: {segmentCount} / 5
          </p>
        )}

        {!isRecording && segmentCount > 0 && (
          <p className="progress-note">
            Completed mock stream ({segmentCount} segments emitted).
          </p>
        )}

        {errorMsg && <p className="error-note">{errorMsg}</p>}
      </section>

      <footer className="shortcut-hint">
        Press <kbd>⌥</kbd> + <kbd>⌘</kbd> + <kbd>R</kbd> anywhere to toggle the
        floating overlay.
      </footer>
    </main>
  );
}

export default App;
