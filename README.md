# Vinxa Live

A macOS desktop application built with Tauri v2, Rust, and React/TypeScript.

## Phase 1: UI & Mock Pipeline

Phase 1 establishes the desktop UI shell, floating live-transcript overlay, global shortcut integration, and a mock Rust backend pipeline so the end-to-end UI flow can be tested without real audio capture or database dependencies.

### What Was Built

- **Floating Transcript Overlay (`src/components/Overlay.tsx`)**: A transparent, always-on-top, frameless second Tauri window (`label: "overlay"`) rendered with a dark semi-transparent surface (`rgba(30, 30, 30, 0.9)`), monospace typography, bold speaker labels, auto-scrolling transcript feed, draggable header, and a **Close** button to hide the window.
- **Global Hotkey (`src-tauri/src/lib.rs`)**: Registers **`⌥⌘R`** (`Alt+Cmd+R`) via `tauri-plugin-global-shortcut` to toggle visibility of the floating `"overlay"` window from anywhere on macOS.
- **Mock Pipeline (`src-tauri/src/commands.rs`)**: Exposes the `start_mock_capture` Tauri command, which spawns an async task that emits 5 `transcript-segment` events (`TranscriptSegment` payloads) spaced 2 seconds apart, alternating between `Speaker 1 (Client)` and `Speaker 2 (Consultant)`.
- **Main Dashboard (`src/App.tsx`)**: Routes by window label in `src/main.tsx` and provides a **Start Mock Recording** button with a red pulsing indicator while the mock stream is active.

### Global Hotkey

- **`⌥⌘R` (`Alt+Cmd+R`)**: Toggle the Live Transcript overlay window (show/hide).

### Running the App

Install JavaScript dependencies (if not already installed) and launch the Tauri development app:

```bash
npm install
npm run tauri dev
```

## Recommended IDE Setup

- [VS Code](https://code.visualstudio.com/) + [Tauri](https://marketplace.visualstudio.com/items?itemName=tauri-apps.tauri-vscode) + [rust-analyzer](https://marketplace.visualstudio.com/items?itemName=rust-lang.rust-analyzer)
