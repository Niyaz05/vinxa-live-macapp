import { useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import "./Overlay.css";

export interface TranscriptSegment {
  speaker: string;
  text: string;
  start_ms: number;
  end_ms: number;
}

function Overlay() {
  const [segments, setSegments] = useState<TranscriptSegment[]>([]);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let isMounted = true;
    let unlistenFn: (() => void) | undefined;

    listen<TranscriptSegment>("transcript-segment", (event) => {
      if (!isMounted) return;
      setSegments((prev) => [...prev, event.payload]);
    }).then((unlisten) => {
      if (isMounted) {
        unlistenFn = unlisten;
      } else {
        unlisten();
      }
    });

    return () => {
      isMounted = false;
      if (unlistenFn) {
        unlistenFn();
      }
    };
  }, []);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [segments]);

  async function handleClose() {
    await getCurrentWebviewWindow().hide();
  }

  return (
    <div className="overlay-container">
      <header className="overlay-header" data-tauri-drag-region>
        <span className="overlay-title" data-tauri-drag-region>
          Live Transcript
        </span>
        <button
          type="button"
          className="overlay-close-btn"
          onClick={handleClose}
        >
          Close
        </button>
      </header>

      <div className="overlay-transcript" ref={scrollRef}>
        {segments.length === 0 ? (
          <p className="overlay-empty">
            Waiting for transcript segments...
          </p>
        ) : (
          segments.map((segment, index) => {
            const isConsultant = segment.speaker.includes("Speaker 2");
            return (
              <div
                key={`${segment.start_ms}-${index}`}
                className="overlay-segment"
              >
                <span
                  className={`overlay-speaker ${isConsultant ? "consultant" : ""}`}
                >
                  {segment.speaker}:
                </span>
                <span className="overlay-text">{segment.text}</span>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

export default Overlay;
