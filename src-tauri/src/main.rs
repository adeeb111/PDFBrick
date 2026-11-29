// Hides the console window on Windows release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod files;
mod index;
mod watch;
mod fonts;
mod office;

fn main() {
    // No tray, no background service, no auto-start: closing the window ends the app.
    tauri::Builder::default()
        // A second launch (right-click on more files, "Open with") hands its files to the
        // window that is already open, then exits.
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            use tauri::{Emitter, Manager};
            let files = files::file_args(argv.into_iter().skip(1));
            if !files.is_empty() {
                let _ = app.emit("open-args", files);
            }
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![fonts::list_system_fonts, fonts::read_font, office::office_to_pdf, files::startup_paths, files::read_file, files::context_menu, files::open_link, files::pdf_reader, files::open_pdf_link, files::save_to, files::save_as, watch::pick_watch_folder, watch::list_watch_folder, watch::read_watch_file, watch::write_watch_file, watch::file_away, watch::forget_watch_folder, index::search_folders, index::add_search_folder, index::remove_search_folder, index::list_search_files, index::read_search_file])
        .run(tauri::generate_context!())
        .expect("PDFBrick failed to start");
}
