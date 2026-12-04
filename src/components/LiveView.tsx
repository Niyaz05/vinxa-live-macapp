import { useEffect, useRef, useState } from "react";
import { formatMs } from "../hooks/useTranscript";
import type {
  AudioDeviceInfo,
  ModelStatus,
  TranscriptSegment,
  TranscriptionStatusPayload,
} from "../types/transcript";

interface LiveViewProps {
  segments: TranscriptSegment[];
  partial: TranscriptSegment | null;
  audioLevel: number;
  status: TranscriptionStatusPayload;
  mockActive: boolean;
  modelStatus: ModelStatus | null;
  devices: AudioDeviceInfo[];
  selectedDevice: string;
  onSelectDevice: (name: string) => void;
  onRefreshDevices: () => void;
  onStart: () => void;
  onStop: () => void;
  onStartMock: () => void;
  onClear: () => void;
  errorMsg: string | null;
}

export function LiveView({
  segments,
  partial,
  audioLevel,
  status,
  mockActive,
  modelStatus,
  devices,
  selectedDevice,
  onSelectDevice,
  onRefreshDevices,
  onStart,
  onStop,
  onStartMock,
  onClear,
  errorMsg,
}: LiveViewProps) {
  const isListening = status.state === "listening";
  const isLoading = status.state === "loading";
  const isActive = isListening || isLoading || mockActive;

  const [elapsedSec, setElapsedSec] = useState(0);
  const [autoScroll, setAutoScroll] = useState(true);
  const [copied, setCopied] = useState(false);
  const feedRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isListening && !mockActive) {
      return;
    }
    setElapsedSec(0);
    const id = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [isListening, mockActive]);

  useEffect(() => {
    if (autoScroll && feedRef.current) {
      feedRef.current.scrollTop = feedRef.current.scrollHeight;
    }
  }, [segments, partial, autoScroll]);

  function handleScroll() {
    const el = feedRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    setAutoScroll(distance < 40);
  }

  async function handleCopy() {
    if (segments.length === 0) return;
    const formatted = segments
      .map(
        (s) =>
          `[${formatMs(s.start_ms)}] ${s.speaker}${s.language ? ` (${s.language})` : ""}: ${s.text}`,
      )
      .join("\n");
    try {
      await navigator.clipboard.writeText(formatted);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  }

  function getStatusChip(): { label: string; tone: string } {
    if (status.state === "loading") {
      return { label: "Loading model...", tone: "warn" };
    }
    if (status.state === "listening" || mockActive) {
      return { label: "Listening", tone: "live" };
    }
    if (status.state === "error") {
      return { label: "Error", tone: "danger" };
    }
    if (modelStatus && !modelStatus.available) {
      return { label: `Model missing (${modelStatus.model_size})`, tone: "danger" };
    }
    if (modelStatus?.available) {
      return { label: `Model ready (${modelStatus.model_size})`, tone: "ok" };
    }
    return { label: "Checking model...", tone: "neutral" };
  }

  const chip = getStatusChip();
  const meterPct = Math.round(Math.min(1, Math.max(0, audioLevel)) * 100);

  return (
    <div className="view-shell">
      <header className="view-header">
        <div>
          <h1 className="view-title">Live Transcription</h1>
          <p className="view-subtitle">
            Local Whisper speech-to-text · Toggle floating overlay with{" "}
            <kbd>⌥⌘R</kbd>
          </p>
        </div>
        <span className={`status-chip ${chip.tone}`} role="status">
          <span className={`chip-dot ${chip.tone}`} aria-hidden="true" />
          {chip.label}
        </span>
      </header>

      {modelStatus && !modelStatus.available && (
        <div className="alert-banner danger" role="alert">
          <div>
            <strong>Whisper model not found</strong> ({modelStatus.file_name}).
            Download it once from the project root before starting:
          </div>
          <code className="command-code">{modelStatus.download_command}</code>
        </div>
      )}

      {errorMsg && (
        <div className="alert-banner danger" role="alert">
          {errorMsg}
        </div>
      )}

      <section className="controls-bar" aria-label="Recording controls">
        <div className="primary-controls">
          {!isActive ? (
            <button
              type="button"
              className="btn-primary record-btn"
              onClick={onStart}
              disabled={modelStatus !== null && !modelStatus.available}
            >
              <span className="record-dot" aria-hidden="true" />
              Start
            </button>
          ) : (
            <button
              type="button"
              className="btn-danger record-btn"
              onClick={onStop}
              disabled={mockActive}
            >
              <span className="record-dot pulsing" aria-hidden="true" />
              {isLoading ? "Loading..." : "Stop"}
            </button>
          )}

          <div className="timer-box" aria-label="Elapsed recording time">
            {formatMs(elapsedSec * 1000)}
          </div>

          <div className="meter-wrap" title="Microphone input level">
            <span className="meter-label">Mic</span>
            <div
              className="meter-track"
              role="progressbar"
              aria-label="Microphone input level"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={meterPct}
            >
              <div
                className="meter-fill"
                style={{ width: `${meterPct}%` }}
              />
            </div>
          </div>
        </div>

        <div className="secondary-controls">
          <label className="device-select-label">
            <span className="sr-only">Microphone device</span>
            <select
              className="select-input"
              value={selectedDevice}
              onChange={(e) => onSelectDevice(e.target.value)}
              disabled={isActive}
              aria-label="Microphone device"
            >
              <option value="">System Default Mic</option>
              {devices.map((d) => (
                <option key={d.name} value={d.name}>
                  {d.name}
                  {d.is_default ? " (Default)" : ""}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="btn-ghost"
            onClick={onRefreshDevices}
            disabled={isActive}
            title="Refresh microphone list"
          >
            Refresh
          </button>
          {!isActive && (
            <button
              type="button"
              className="btn-ghost"
              onClick={onStartMock}
              title="Test UI pipeline without microphone"
            >
              Mock Demo
            </button>
          )}
        </div>
      </section>

      <section className="transcript-panel">
        <div className="transcript-toolbar">
          <span className="toolbar-count">
            {segments.length} {segments.length === 1 ? "segment" : "segments"}
          </span>
          <div className="toolbar-actions">
            <button
              type="button"
              className="btn-ghost"
              onClick={handleCopy}
              disabled={segments.length === 0}
            >
              {copied ? "Copied" : "Copy transcript"}
            </button>
            <button
              type="button"
              className="btn-ghost"
              onClick={onClear}
              disabled={segments.length === 0 && !partial}
            >
              Clear
            </button>
          </div>
        </div>

        <div className="transcript-feed-wrap">
          <div
            className="transcript-feed"
            ref={feedRef}
            onScroll={handleScroll}
            aria-live="polite"
          >
            {segments.length === 0 && !partial ? (
              <div className="empty-state">
                <p className="empty-headline">Press Start and speak</p>
                <p className="empty-hint">
                  Audio is captured from your microphone and transcribed
                  locally on your Mac with Whisper.
                </p>
              </div>
            ) : (
              <>
                {segments.map((seg, idx) => (
                  <article
                    key={`${seg.start_ms}-${idx}`}
                    className="segment-row"
                  >
                    <div className="segment-meta">
                      <span
                        className={`speaker-tag ${seg.speaker === "Me" ? "me" : "other"}`}
                      >
                        {seg.speaker}
                      </span>
                      <span className="timestamp-tag">
                        {formatMs(seg.start_ms)}
                      </span>
                      {seg.language && (
                        <span className="lang-badge">
                          {seg.language.toUpperCase()}
                        </span>
                      )}
                    </div>
                    <p className="segment-text">{seg.text}</p>
                  </article>
                ))}

                {partial && (
                  <article className="segment-row partial">
                    <div className="segment-meta">
                      <span className="speaker-tag me">{partial.speaker}</span>
                      <span className="timestamp-tag">
                        {formatMs(partial.start_ms)}
                      </span>
                      {partial.language && (
                        <span className="lang-badge">
                          {partial.language.toUpperCase()}
                        </span>
                      )}
                    </div>
                    <p className="segment-text partial-text">{partial.text}</p>
                  </article>
                )}
              </>
            )}
          </div>

          {!autoScroll && (
            <button
              type="button"
              className="jump-latest-btn"
              onClick={() => {
                setAutoScroll(true);
                if (feedRef.current) {
                  feedRef.current.scrollTop = feedRef.current.scrollHeight;
                }
              }}
            >
              Jump to latest
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
