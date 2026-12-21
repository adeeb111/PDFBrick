// Hides the console window on Windows release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod apps;
mod door;
mod appdoor_door;
mod aiswitch;
mod ai;
mod cli;
mod audience;
mod files;
mod asklang;
mod index;
mod watch;
mod site;
mod archive;
mod fonts;
mod office;
mod print;
mod runs;
mod scan;
mod taskicon;
mod bricks;
mod tray;
mod store;
mod meaning;
mod limits;
mod lowbox;
mod kept;

fn main() {
    // pdfbrick run TOOL …, pdfbrick tools, pdfbrick help: a run with no window (cli.rs); anything else is the app
    // args_os: a file name Windows can hold but UTF-8 cannot (a lone surrogate) must not crash the start
    let args: Vec<String> = std::env::args_os().map(|a| a.to_string_lossy().into_owned()).collect();
    // pdfbrick mcp (or --mcp): AppDoor's helper, the one door for AI agents, on this PC and (with --remote) remote ones:
    // no window, it passes each message to the running PDFBrick and back (appdoor_door.rs). PDFBrick is started in the
    // tray when it is not running, as before.
    if matches!(args.get(1).map(String::as_str), Some("mcp") | Some("--mcp")) {
        if appdoor::pipe::connect("pdfbrick").is_err() {
            if let Ok(exe) = std::env::current_exe() { let _ = std::process::Command::new(exe).arg("--tray").spawn(); }
            eprintln!("PDFBrick: starting PDFBrick in the tray for the AI agent.");
            /* (its door opens once its page has the catalog: up to a minute on a slow PC) */
            for _ in 0..150 { std::thread::sleep(std::time::Duration::from_millis(400)); if appdoor::pipe::connect("pdfbrick").is_ok() { break; } }
        }
        std::process::exit(appdoor::helper("pdfbrick", "PDFBrick"));
    }
    let job = match cli::parse(&args) {
        cli::Parsed::App => None,
        cli::Parsed::Usage(text, code) => if code == 0 { cli::finish(&text, "", 0) } else { cli::finish("", &format!("{text}\n"), code) },
        cli::Parsed::Run(job) => Some(job),
    };
    let cli_run = job.is_some();
    // the window's mark for the installer (tray.rs); command-line runs and `pdfbrick mcp` make none
    if !cli_run { tray::hold_window_mark(); }
    let mut builder = tauri::Builder::default();
    if job.is_none() {
        builder = builder
        // A second launch (right-click on more files, "Open with") hands its files to the
        // window that is already open, then exits. A command-line run stays on its own.
        .plugin(tauri_plugin_single_instance::init(|app, argv, cwd| {
            // a second launch from a console names files from its own folder, not this one's: made full paths here
            let files: Vec<String> = files::file_args(argv.into_iter().skip(1))
                .into_iter()
                .map(|a| if a.starts_with("--") || std::path::Path::new(&a).is_absolute() { a } else { std::path::Path::new(&cwd).join(&a).to_string_lossy().into_owned() })
                .collect();
            files::grant_args(app, &files);
            if !files.is_empty() {
                // kept until the page listens, if it does not yet (a second launch during start-up)
                files::hand_over(app, files);
            }
            // (a window hidden in the tray comes back too)
            tray::show_main(app);
        }));
    }
    // Closing the window ends the app, unless the person turned on the tray runner for watched folders (tray.rs).
    let in_tray = tray::started_in_tray(&args);
    let built = builder
        .plugin(tauri_plugin_dialog::init())
        // The window is made here, not in tauri.conf.json, so a file it was started with is known before the
        // page draws: the app shows "Opening …" instead of flashing the start screen first.
        .setup(move |app| {
            if let Some(job) = job { return cli::setup(app, job); }
            let started = files::startup_args();
            files::grant_args(app.handle(), &started);
            let names: Vec<String> = started
                .into_iter()
                .filter(|a| !a.starts_with("--"))
                .map(|p| p.rsplit(['\\', '/']).next().unwrap_or(&p).to_string())
                .collect();
            /* the Store copy: updates come from the Store, and the right-click menu is part of its package */
            let script = format!("window.__PDFBRICK_OPENING__ = {};{}", serde_json::to_string(&names).unwrap_or_else(|_| "[]".into()), if store::packaged() { "window.__PDFBRICK_STORE__ = true;" } else { "" });
            tauri::WebviewWindowBuilder::new(app, "main", tauri::WebviewUrl::default())
                .title("PDFBrick")
                .inner_size(1366.0, 768.0)
                .min_inner_size(960.0, 600.0)
                .center()
                .initialization_script(&script)
                .visible(!in_tray)
                .build()?;
            if in_tray { tray::start_hidden(app.handle()); }
            /* (an AI switch left on "AI apps (MCP)" from before Agentic AI becomes Ask, with agents on Look) */
            door::carry_over();
            door::include_chosen(app.handle());
            Ok(())
        })
        // Files dropped on the window are the person's choice: the page may read them.
        .on_window_event(|w, e| {
            // the tray runner keeps watched folders going: the window hides instead of closing
            if let tauri::WindowEvent::CloseRequested { api, .. } = e {
                if w.label() == "main" && tray::tray_hides() { api.prevent_close(); let _ = w.hide(); }
            }
            // the audience's window goes with the main one (it would keep the app running on the projector)
            if matches!(e, tauri::WindowEvent::Destroyed) && w.label() == "main" { use tauri::Manager; audience::close_audience(w.app_handle().clone()); }
            // closed by its own X, or with the main window: not sent
            if matches!(e, tauri::WindowEvent::Destroyed) && (w.label() == ai::WINDOW || w.label() == "main") { use tauri::Manager; ai::closed(w.app_handle(), w.label() == "main"); }
            if let tauri::WindowEvent::DragDrop(tauri::DragDropEvent::Drop { paths, .. }) = e {
                use tauri::Manager;
                files::grant(w.app_handle(), paths.iter().cloned());
            }
        })
        .on_webview_event(|w, e| {
            if let tauri::WebviewEvent::DragDrop(tauri::DragDropEvent::Drop { paths, .. }) = e {
                use tauri::Manager;
                files::grant(w.app_handle(), paths.iter().cloned());
            }
        })
        // the app's commands answer the main window only: another window (the audience's in presenter view, a print
        // preview) can call none of them
        .invoke_handler({
            let handler: Box<dyn Fn(tauri::ipc::Invoke) -> bool + Send + Sync> = Box::new(tauri::generate_handler![appdoor_door::appdoor_open, appdoor_door::appdoor_answer, appdoor_door::appdoor_settings, appdoor_door::appdoor_set, appdoor_door::appdoor_history, door::door_get, door::door_set, door::door_folder_add, door::door_folder_remove, door::door_list, door::door_read, door::door_write, apps::apps_list, apps::apps_add, apps::apps_set, apps::app_open, apps::app_send, apps::app_yes, apps::app_close, apps::apps_close_all, fonts::list_system_fonts, fonts::read_font, office::office_to_pdf, files::startup_paths, files::read_file, files::file_key, files::pick_files, files::import_recent, files::context_menu, files::open_link, files::pdf_reader, files::open_pdf_link, files::show_in_folder, ai::ai_save_key, ai::ai_has_key, ai::ai_addresses, ai::ai_forget_address, ai::ai_dont_send, ai::ai_cancel, ai::ai_ask, ai::ai_models, ai::ai_shown, ai::ai_answer, ai::ai_exe_path, ai::ai_mcp_folder, files::save_to, files::save_as, files::pick_save, files::save_picked, files::forget_pick, audience::open_audience, audience::close_audience, files::read_stamp, files::file_stamp, files::file_owner, files::claim_file, files::release_file, files::save_beside, files::allow_again, watch::pick_watch_folder, watch::list_watch_folder, watch::read_watch_file, watch::write_watch_file, watch::forget_watch_folder, site::pick_site_folder, site::list_site_files, site::read_site_file, site::write_site_file, site::finish_site_files, site::open_site_page, archive::archive_open, archive::archive_read, archive::archive_new, archive::archive_add, archive::archive_copy, archive::archive_drop, archive::archive_done, asklang::ask_languages, asklang::ask_languages_open, aiswitch::ai_switch_get, aiswitch::ai_switch_set, index::search_folders, index::add_search_folder, index::remove_search_folder, index::known_folders, index::add_known_folder, index::trash_search_file, index::list_search_files, index::read_search_file, print::list_printers, print::list_jobs, print::cancel_job, print::print_pdf, scan::scan_page, cli::cli_input, cli::cli_output, cli::cli_done, taskicon::set_task_icon, bricks::brick_disk, bricks::brick_read, bricks::brick_write, tray::set_tray, tray::set_autostart, meaning::meaning_read, meaning::meaning_ready, meaning::pack_read, tray::tray_stay, tray::tray_hides, index::rename_search_file, kept::kept_list, kept::kept_read, kept::kept_restore]);
            move |invoke: tauri::ipc::Invoke| {
                let (label, own) = (invoke.message.webview().label().to_string(), ai::WINDOW_COMMANDS.contains(&invoke.message.command()));
                // (the window that shows what will go to an AI model has its two commands, and the main window has not)
                if (label == "main" && !own) || (label == ai::WINDOW && own) { handler(invoke) }
                else { invoke.resolver.reject("Not allowed from this window."); true }
            }
        })
        .build(tauri::generate_context!());
    match built {
        Ok(app) => app.run(move |_, e| match e {
            // a command-line run closes its window first, then removes its browser data, then ends (cli::close_and_clear)
            tauri::RunEvent::ExitRequested { code: None, api, .. } if cli_run && cli::CLOSING.load(std::sync::atomic::Ordering::SeqCst) => api.prevent_exit(),
            // owner files (~$Report.docx) this run left beside shared files go, so Office users stop seeing it open
            tauri::RunEvent::Exit => { apps::apps_close_all(); files::release_all() }
            _ => {}
        }),
        // a start that fails (most often WebView2 missing or broken) ends with a message and exit code 2, not a crash
        Err(e) => {
            cli::finish("", &format!("PDFBrick could not start: {e}. If this mentions WebView2, install the Microsoft Edge WebView2 Runtime and try again.
"), 2);
        }
    }
}
