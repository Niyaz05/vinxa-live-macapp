import type {
  AppSettings,
  AudioDeviceInfo,
  ModelSize,
  ModelStatus,
} from "../types/transcript";

interface SettingsViewProps {
  settings: AppSettings;
  onChange: (next: AppSettings) => void;
  modelStatus: ModelStatus | null;
  devices: AudioDeviceInfo[];
  onRefreshDevices: () => void;
  onRefreshModel: (size: ModelSize) => void;
}

const LANGUAGE_OPTIONS = [
  { value: "auto", label: "Auto-detect (Multilingual)" },
  { value: "en", label: "English (en)" },
  { value: "hi", label: "Hindi (hi)" },
  { value: "es", label: "Spanish (es)" },
  { value: "fr", label: "French (fr)" },
  { value: "de", label: "German (de)" },
  { value: "ja", label: "Japanese (ja)" },
  { value: "zh", label: "Chinese (zh)" },
];

export function SettingsView({
  settings,
  onChange,
  modelStatus,
  devices,
  onRefreshDevices,
  onRefreshModel,
}: SettingsViewProps) {
  function handleModelChange(modelSize: ModelSize) {
    onChange({ ...settings, modelSize });
    onRefreshModel(modelSize);
  }

  return (
    <div className="view-shell">
      <header className="view-header">
        <div>
          <h1 className="view-title">Settings</h1>
          <p className="view-subtitle">
            Configure local Whisper model, language, and microphone input
          </p>
        </div>
      </header>

      <div className="settings-grid">
        <section className="settings-card">
          <h2 className="settings-card-title">Whisper Model</h2>
          <p className="settings-desc">
            Runs 100% locally via whisper.cpp (Metal accelerated on Apple
            Silicon).
          </p>

          <label className="field-label">
            <span>Model size</span>
            <select
              className="select-input"
              value={settings.modelSize}
              onChange={(e) => handleModelChange(e.target.value as ModelSize)}
            >
              <option value="base">Base (ggml-base.bin · Fast, ~142 MB)</option>
              <option value="small">
                Small (ggml-small.bin · Higher accuracy, ~466 MB)
              </option>
            </select>
          </label>

          {modelStatus && (
            <div className="model-status-box">
              <div className="model-status-row">
                <span
                  className={`status-chip ${modelStatus.available ? "ok" : "danger"}`}
                >
                  {modelStatus.available ? "Installed" : "Missing"}
                </span>
                <button
                  type="button"
                  className="btn-ghost small"
                  onClick={() => onRefreshModel(settings.modelSize)}
                >
                  Recheck
                </button>
              </div>
              <p className="path-note">Path: {modelStatus.path}</p>
              {!modelStatus.available && (
                <div>
                  <p className="muted-note">Run in terminal to download:</p>
                  <code className="command-code">
                    {modelStatus.download_command}
                  </code>
                </div>
              )}
            </div>
          )}
        </section>

        <section className="settings-card">
          <h2 className="settings-card-title">Language</h2>
          <p className="settings-desc">
            Auto-detect works across multilingual calls and populates the
            language badge on each segment.
          </p>

          <label className="field-label">
            <span>Transcription language</span>
            <select
              className="select-input"
              value={settings.language}
              onChange={(e) =>
                onChange({ ...settings, language: e.target.value })
              }
            >
              {LANGUAGE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
        </section>

        <section className="settings-card">
          <h2 className="settings-card-title">Microphone</h2>
          <p className="settings-desc">
            Choose the input device used when you press Start.
          </p>

          <div className="field-row">
            <label className="field-label grow">
              <span>Input device</span>
              <select
                className="select-input"
                value={settings.deviceName}
                onChange={(e) =>
                  onChange({ ...settings, deviceName: e.target.value })
                }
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
            >
              Refresh
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
