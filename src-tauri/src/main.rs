// Hides the console window on Windows release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // No tray, no background service, no auto-start: closing the window ends the app.
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("orkpdf failed to start");
}
