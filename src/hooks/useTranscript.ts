import { useCallback, useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import type {
  TranscriptSegment,
  TranscriptionStatusPayload,
} from "../types/transcript";

export function formatMs(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function useTranscript() {
  const [segments, setSegments] = useState<TranscriptSegment[]>([]);
  const [partial, setPartial] = useState<TranscriptSegment | null>(null);
  const [audioLevel, setAudioLevel] = useState<number>(0);
  const [status, setStatus] = useState<TranscriptionStatusPayload>({
    state: "idle",
    message: null,
  });
  const [mockActive, setMockActive] = useState<boolean>(false);

  useEffect(() => {
    let isMounted = true;
    const unlisteners: Array<() => void> = [];

    Promise.all([
      listen<TranscriptSegment>("transcript-partial", (event) => {
        if (!isMounted) return;
        setPartial(event.payload);
      }),
      listen<TranscriptSegment>("transcript-segment", (event) => {
        if (!isMounted) return;
        setPartial(null);
        setSegments((prev) => [...prev, event.payload]);
      }),
      listen<number>("audio-level", (event) => {
        if (!isMounted) return;
        setAudioLevel(typeof event.payload === "number" ? event.payload : 0);
      }),
      listen<TranscriptionStatusPayload>("transcription-status", (event) => {
        if (!isMounted) return;
        setStatus(event.payload);
        if (event.payload.state !== "listening") {
          setPartial(null);
        }
      }),
      listen("mock-capture-finished", () => {
        if (!isMounted) return;
        setMockActive(false);
        setStatus({ state: "idle", message: null });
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

  const clear = useCallback(() => {
    setSegments([]);
    setPartial(null);
  }, []);

  return {
    segments,
    partial,
    audioLevel,
    status,
    mockActive,
    setMockActive,
    setStatus,
    clear,
  };
}
