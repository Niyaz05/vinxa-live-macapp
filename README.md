# Vinxa Live

A macOS desktop application built with **Tauri v2**, **Rust**, and **React/TypeScript** for local, private live speech transcription using **whisper.cpp** (`whisper-rs`) and encrypted **SQLCipher** storage. Everything runs on-device—no cloud APIs or telemetry.

---

## Prerequisites (Fresh Mac Setup)

Install the required native and JavaScript toolchains before building:

1. **Xcode Command Line Tools** (provides `clang`, C/C++ headers, and macOS SDKs):
   ```bash
   xcode-select --install
   ```
2. **Homebrew** (if not installed):
   ```bash
   /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
   ```
3. **Node.js (LTS)** & **CMake** (CMake is required by `whisper-rs` to compile `whisper.cpp`):
   ```bash
   brew install node cmake
   ```
4. **Perl** (required by `openssl-src` when building vendored OpenSSL for SQLCipher; macOS ships `/usr/bin/perl`, or install via Homebrew if missing):
   ```bash
   perl -v || brew install perl
   ```
5. **Rust (`rustup`)**:
   ```bash
   curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
   ```
   Restart your terminal and verify:
   ```bash
   rustc --version && cargo --version
   ```

---

## Getting Started & Run Commands

1. **Clone the repository and install JS dependencies:**
   ```bash
   git clone https://github.com/Niyaz05/vinxa-live-macapp.git
   cd vinxa-live-macapp
   npm install
   ```

2. **Download a multilingual Whisper model:**
   ```bash
   ./scripts/download-model.sh base
   ```
   To download the higher-accuracy `small` model instead (or in addition):
   ```bash
   ./scripts/download-model.sh small
   ```
   Models are saved to `~/Library/Application Support/com.shaikniyaz.vinxa-live/models/`.

3. **Run in development mode:**
   ```bash
   npm run tauri dev
   ```
   > **Note on first build speed:** The very first `cargo` build takes a few minutes because it compiles vendored OpenSSL (for SQLCipher), `whisper.cpp` (with Metal on Apple Silicon), and Tauri's Rust crates. Subsequent builds are incremental and fast.

4. **Frontend build / typecheck:**
   ```bash
   npm run build
   npx tsc --noEmit
   ```

5. **Production macOS bundle build:**
   ```bash
   npm run tauri build
   ```

6. **Rust checks, tests, formatting, and linting (run from `src-tauri/`):**
   ```bash
   cd src-tauri
   cargo check
   cargo test
   cargo fmt --check
   cargo clippy
   ```

---

## First-Run Checklist

1. Launch `npm run tauri dev` and wait for Vite + Cargo to finish compiling.
2. **Grant Microphone Permission:** When you click **Start** for the first time, macOS prompts for microphone access.
   - During `npm run tauri dev`, macOS grants microphone permission to the **Terminal app or IDE** (e.g., Terminal, iTerm2, VS Code) that launched the dev server.
   - In a packaged `.app` (`npm run tauri build`), macOS grants permission directly to **Vinxa Live** (`NSMicrophoneUsageDescription` in `src-tauri/Info.plist`).
3. **What you should see:**
   - The **Vinxa Live** main window (`960x680`) opens automatically with a left sidebar (**Live**, **Library**, **Settings**).
   - The top-right status chip reads **Model ready (base)** (or **Model missing** with the exact download command if you skipped step 2).
   - Clicking **Start** switches the chip to **Listening**, moves the **Mic** level bar as you speak, streams dimmed italic partial text (`transcript-partial`), and firms up each sentence (`transcript-segment`) when you pause.
   - Clicking **Stop** finishes and saves the encrypted session so it immediately appears in **Library** and is searchable via FTS5.
4. **Open the Floating Overlay:** Press **`⌥⌘R`** (`Option + Command + R`) from anywhere to toggle the transparent always-on-top **Live Transcript** overlay window.

---

## Architecture Overview

```text
AudioSource (MicSource via cpal, or SystemAudioSource stub)
   │  16 kHz mono f32 PCM chunks
   ▼
Whisper Worker (background thread, rolling window + RMS VAD gate)
   ├── emits `audio-level` ──────────────────────────────► Main UI meter
   ├── emits `transcript-partial` ───────────────────────► useTranscript() (Main + Overlay)
   └── on pause ─► SqliteStorage (SQLCipher + Keychain) ─► emits `transcript-segment`
```

- **Shared Data Contract (`src-tauri/src/models.rs`)**: `TranscriptSegment` (`speaker`, `language`, `text`, `start_ms`, `end_ms`), `Session`, and `AudioChunk`.
- **Audio Capture (`src-tauri/src/audio/`)**: `AudioSource` trait (`mod.rs`), `cpal`-based `MicSource` (`mic.rs`) with downmixing + linear resampling (`resample.rs`), and `SystemAudioSource` stub (`system.rs`).
- **Whisper Pipeline (`src-tauri/src/whisper/`)**: Model lookup & caching (`mod.rs`) and background rolling-window inference worker (`worker.rs`).
- **Encrypted Storage (`src-tauri/src/storage/`)**: `SqliteStorage` using `rusqlite` + `bundled-sqlcipher-vendored-openssl`, FTS5 trigram search (`search.rs`), versioned migrations (`schema.rs`), and 32-byte key stored in macOS Keychain (`keychain.rs`).

### Tauri Commands & Events

**Commands (`src-tauri/src/commands.rs`):**
- `start_transcription(device_name?, model_size?, language?)` — loads/reuses model, opens mic stream, creates DB session, spawns worker.
- `stop_transcription()` — drains trailing audio, joins worker thread, finishes DB session duration.
- `list_audio_devices()` — enumerates available macOS microphone inputs.
- `get_model_status(model_size?)` — checks whether `ggml-base.bin` / `ggml-small.bin` exists and returns the download command if missing.
- `start_mock_capture()` — fallback demo command emitting 5 alternating mock segments.
- `list_sessions()`, `load_segments(session_id)`, `search_transcripts(query)`, `delete_session(session_id)` — encrypted session library operations.

**Events:**
- `transcript-partial` (`TranscriptSegment`)
- `transcript-segment` (`TranscriptSegment`)
- `audio-level` (`number` `0.0..1.0`)
- `transcription-status` (`{ state, message }`)
- `mock-capture-finished` (`()`)

---

## Phase 1: UI & Mock Pipeline (Updated)

- **Floating Transcript Overlay (`src/components/Overlay.tsx`)**: Transparent, always-on-top, frameless second Tauri window (`label: "overlay"`) toggled globally via **`⌥⌘R`**, sharing the `useTranscript` hook (`src/hooks/useTranscript.ts`) so both partials and finalized segments appear in sync.
- **Main Dashboard (`src/App.tsx`)**: Routed by window label in `src/main.tsx`, providing **Live**, **Library**, and **Settings** views, plus a **Mock Demo** button in the Live toolbar for testing UI streaming without a microphone or model.

---

## What Is Mocked / Not Done Yet

- **System Audio Capture (ScreenCaptureKit)**: Owned by a teammate. Currently `src-tauri/src/audio/system.rs` contains a `SystemAudioSource` stub implementing `AudioSource` with a `TODO(teammate)` marker where ScreenCaptureKit 16 kHz mono f32 chunks will plug into the pipeline.
- **Mock Fallback**: `start_mock_capture` (the **Mock Demo** button in Live view) remains available to exercise the UI event flow without microphone input.

---

## Troubleshooting

- **Blank or missing window on `npm run tauri dev`:**
  - Verify `src-tauri/tauri.conf.json` has `"visible": true` on `"main"`, `build.devUrl` matches `vite.config.ts` (`http://localhost:1420`), and both `"main"` and `"overlay"` are listed in `src-tauri/capabilities/default.json`.
  - Check the terminal for Rust panic/compile errors or open WebView DevTools (`Cmd + Option + I`) to check for JS console errors.
- **Port `1420` already in use:**
  - Find and stop the leftover Vite process: `lsof -ti :1420 | xargs kill`
- **Missing Whisper model error:**
  - Run `./scripts/download-model.sh base` (or `small`) from the repo root.
- **Microphone permission denied:**
  - Open **System Settings → Privacy & Security → Microphone** and enable access for your Terminal/IDE (when running `npm run tauri dev`) or **Vinxa Live** (when running a built bundle), then restart the app.
- **Slow first Rust build / SQLCipher / OpenSSL errors:**
  - Ensure `xcode-select --install`, `cmake`, and `perl` are installed. First-time compilation of `openssl-src` and `whisper-rs-sys` can take several minutes.
- **Resetting local app data & encryption key:**
  - Delete the database directory: `rm -rf "$HOME/Library/Application Support/com.shaikniyaz.vinxa-live"`
  - If needed, remove the Keychain item `com.shaikniyaz.vinxa-live` (`sqlcipher-db-key`) in **Keychain Access**.
