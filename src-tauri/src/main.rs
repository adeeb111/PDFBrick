// Hides the console window on Windows release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod fonts;
mod office;

fn main() {
    // No tray, no background service, no auto-start: closing the window ends the app.
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![fonts::list_system_fonts, fonts::read_font, office::office_to_pdf])
        .run(tauri::generate_context!())
        .expect("orkpdf failed to start");
}
