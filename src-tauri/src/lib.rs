pub mod commands;
pub mod models;

use commands::start_mock_capture;
use tauri::Manager;
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

fn toggle_overlay_window(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("overlay") {
        match window.is_visible() {
            Ok(true) => {
                if let Err(err) = window.hide() {
                    eprintln!("Failed to hide overlay window: {err}");
                }
            }
            Ok(false) => {
                if let Err(err) = window.show() {
                    eprintln!("Failed to show overlay window: {err}");
                }
                let _ = window.set_focus();
            }
            Err(err) => eprintln!("Failed to read overlay visibility: {err}"),
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let toggle_shortcut = Shortcut::new(Some(Modifiers::ALT | Modifiers::SUPER), Code::KeyR);

    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(move |app, shortcut, event| {
                    if shortcut == &toggle_shortcut && event.state() == ShortcutState::Pressed {
                        toggle_overlay_window(app);
                    }
                })
                .build(),
        )
        .setup(move |app| {
            // Ensure the main window is visible and focused on launch.
            if let Some(main_win) = app.get_webview_window("main") {
                let _ = main_win.show();
                let _ = main_win.set_focus();
            }

            // Do not abort app startup if the global shortcut is already claimed.
            if let Err(err) = app.global_shortcut().register(toggle_shortcut) {
                eprintln!("Warning: could not register global shortcut Alt+Cmd+R: {err}");
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![start_mock_capture])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
