// Hides the console window on Windows release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod files;
mod index;
mod watch;
mod fonts;
mod office;
mod print;
mod scan;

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
        // The window is made here, not in tauri.conf.json, so a file it was started with is known before the
        // page draws: the app shows "Opening …" instead of flashing the start screen first.
        .setup(|app| {
            let names: Vec<String> = files::startup_paths()
                .into_iter()
                .filter(|a| !a.starts_with("--"))
                .map(|p| p.rsplit(['\\', '/']).next().unwrap_or(&p).to_string())
                .collect();
            let script = format!("window.__PDFBRICK_OPENING__ = {};", serde_json::to_string(&names).unwrap_or_else(|_| "[]".into()));
            tauri::WebviewWindowBuilder::new(app, "main", tauri::WebviewUrl::default())
                .title("PDFBrick")
                .inner_size(1366.0, 768.0)
                .min_inner_size(960.0, 600.0)
                .center()
                .initialization_script(&script)
                .build()?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![fonts::list_system_fonts, fonts::read_font, office::office_to_pdf, files::startup_paths, files::read_file, files::context_menu, files::open_link, files::pdf_reader, files::open_pdf_link, files::save_to, files::save_as, watch::pick_watch_folder, watch::list_watch_folder, watch::read_watch_file, watch::write_watch_file, watch::file_away, watch::forget_watch_folder, index::search_folders, index::add_search_folder, index::remove_search_folder, index::list_search_files, index::read_search_file, print::list_printers, print::list_jobs, print::cancel_job, print::print_pdf, scan::scan_page])
        .run(tauri::generate_context!())
        .expect("PDFBrick failed to start");
}
