// Hides the console window on Windows release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod fonts;
mod office;
mod phone;

fn main() {
    // No tray, no background service, no auto-start: closing the window ends the app.
    tauri::Builder::default()
        .manage(phone::Phone::default())
        .invoke_handler(tauri::generate_handler![fonts::list_system_fonts, fonts::read_font, office::office_to_pdf, phone::phone_start, phone::phone_send, phone::phone_stop])
        .run(tauri::generate_context!())
        .expect("PDFBrick failed to start");
}
