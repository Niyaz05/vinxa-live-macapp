export interface TranscriptSegment {
  speaker: string;
  language: string | null;
  text: string;
  start_ms: number;
  end_ms: number;
}

export interface Session {
  id: number;
  title: string;
  started_at: number;
  duration_sec: number;
  summary: string | null;
}

export interface AudioDeviceInfo {
  name: string;
  is_default: boolean;
}

export interface ModelStatus {
  model_size: "base" | "small" | string;
  file_name: string;
  available: boolean;
  path: string;
  download_command: string;
}

export type TranscriptionStateName = "idle" | "loading" | "listening" | "error";

export interface TranscriptionStatusPayload {
  state: TranscriptionStateName;
  message: string | null;
}

export type ModelSize = "base" | "small";

export interface AppSettings {
  modelSize: ModelSize;
  language: string;
  deviceName: string;
}
