// Hides the console window on Windows release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod acrobat;
mod rights;
mod agents;
mod paths;
mod skill;
mod hidden;
mod review;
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
#[cfg(target_os = "linux")]
mod linux;
mod lowbox;
mod incoming;
mod kept;
mod together;
mod pageview;

/// The window shows PDFBrick's own page and nothing else: a page of the web in its place could pass for PDFBrick.
fn own_page(u: &tauri::Url) -> bool {
    match u.scheme() {
        "http" | "https" => matches!(u.host_str(), Some("tauri.localhost")) || (cfg!(debug_assertions) && matches!(u.host_str(), Some("localhost" | "127.0.0.1"))),
        "tauri" | "about" | "blob" | "data" => true,
        _ => false,
    }
}
#[cfg(test)]
#[test]
fn the_window_goes_nowhere_else() {
    for (u, ok) in [("http://tauri.localhost/index.html", true), ("https://tauri.localhost/", true), ("tauri://localhost/", true), ("about:blank", true),
        ("https://evil.example/", false), ("http://tauri.localhost.evil.example/", false), ("https://evil.example/tauri.localhost", false), ("file:///C:/x.html", false), ("javascript:alert(1)", false)] {
        assert_eq!(own_page(&u.parse().unwrap()), ok, "{u}");
    }
}

fn main() {
    // pdfbrick run TOOL …, pdfbrick tools, pdfbrick help: a run with no window (cli.rs); anything else is the app
    // args_os: a file name Windows can hold but UTF-8 cannot (a lone surrogate) must not crash the start
    let args: Vec<String> = std::env::args_os().map(|a| a.to_string_lossy().into_owned()).collect();
    #[cfg(target_os = "linux")]
    { linux::where_started(true); linux::own_folders(); }
    // pdfbrick mcp: what an AI app on this PC starts; it passes messages to the PDFBrick that is open (agents.rs); no window
    if args.get(1).map(String::as_str) .is_some_and(|a| matches!(a, "mcp" | "--mcp")) { std::process::exit(agents::helper()); }
    let args = match cli::with_settings(args, &mut std::io::stdin()) { Ok(a) => a, Err(e) => cli::finish("", &format!("{e}\n"), 2) };
    let job = match cli::parse(&args) {
        cli::Parsed::App => { #[cfg(target_os = "linux")] linux::with_full_paths(); None }
        cli::Parsed::Usage(text, code) => if code == 0 { cli::finish(&text, "", 0) } else { cli::finish("", &format!("{text}\n"), code) },
        cli::Parsed::Run(job) => Some(job),
    };
    let cli_run = job.is_some();
    #[cfg(target_os = "linux")]
    let job = { let job = job.map(cli::Job::in_full); linux::where_started(false); job };
    // the window's mark for the installer (tray.rs); command-line runs and `pdfbrick mcp` make none
    if !cli_run { tray::hold_window_mark(); }
    let mut builder = tauri::Builder::default();
    if job.is_none() {
        builder = builder
        // A second launch (right-click on more files, "Open with") hands its files to the
        // window that is already open, then exits. A command-line run stays on its own.
        .plugin(tauri_plugin_single_instance::init(|app, argv, cwd| {
            // a second launch from a console names files from its own folder, not this one's: made full paths here
            let files: Vec<String> = files::file_args(argv.iter().skip(1).cloned())
                .into_iter()
                .map(|a| if a.starts_with("--") || std::path::Path::new(&a).is_absolute() { a } else { std::path::Path::new(&cwd).join(&a).to_string_lossy().into_owned() })
                .collect();
            files::grant_args(app, &files);
            /* (sign-in starts it with --tray: the one that is open stays as it is) */
            if tray::only_signed_in(&argv, &files) { return; }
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
        // a page in Web Studio shown with its own scripts, in a frame walled off from the app (pageview.rs)
        .register_uri_scheme_protocol("pbpage", |_, request| pageview::answer(request.uri().path()))
        // The window is made here, not in tauri.conf.json, so a file it was started with is known before the
        // page draws: the app shows "Opening …" instead of flashing the start screen first.
        .setup(move |app| {
            if let Some(job) = job { return cli::setup(app, job); }
            if !cfg!(windows) { office::sweep_at_start(); }
            let started = files::startup_args();
            files::grant_args(app.handle(), &started);
            let names: Vec<String> = started
                .into_iter()
                .filter(|a| !a.starts_with("--"))
                .map(|p| p.rsplit(['\\', '/']).next().unwrap_or(&p).to_string())
                .collect();
            /* the Store copy: updates come from the Store, and the right-click menu is part of its package */
            let script = format!("window.__PDFBRICK_OPENING__ = {};{}", serde_json::to_string(&names).unwrap_or_else(|_| "[]".into()), if store::packaged() { "window.__PDFBRICK_STORE__ = true;" } else { "" });
            #[cfg(target_os = "linux")]
            let script = format!("{script}window.__PDFBRICK_LINUX__ = {};", linux::facts());
            /* Linux: no larger than the screen (a Raspberry Pi's can be 1024 or 1280 wide); nothing else keeps the window's
               left edge on it where no window manager does */
            #[cfg(target_os = "linux")]
            let (wide, high) = app.primary_monitor().ok().flatten().map_or((1366.0, 768.0), |m| { let s = m.size().to_logical::<f64>(m.scale_factor()); (s.width.min(1366.0), s.height.min(768.0)) });
            #[cfg(not(target_os = "linux"))]
            let (wide, high) = (1366.0, 768.0);
            /* (and it can be made as small as the smallest of the screens: a desktop scaled to 200% leaves 960 by 540) */
            #[cfg(target_os = "linux")]
            let least = app.available_monitors().unwrap_or_default().iter().map(|m| m.size().to_logical::<f64>(m.scale_factor())).fold((f64::min(960.0, wide), f64::min(600.0, high)), |l, s| (l.0.min(s.width), l.1.min(s.height)));
            #[cfg(not(target_os = "linux"))]
            let least = (960.0, 600.0);
            tauri::WebviewWindowBuilder::new(app, "main", tauri::WebviewUrl::default())
                .title("PDFBrick")
                .inner_size(wide, high)
                .min_inner_size(least.0, least.1)
                .center()
                .initialization_script(&script)
                .visible(!in_tray)
                .on_navigation(own_page)
                .build()?;
            if in_tray { tray::start_hidden(app.handle()); }
            // AI apps come in only while Your agent is chosen; one that cannot is told in Settings (agents_get)
            if let Err(e) = agents::follow_switch(app.handle()) { eprintln!("PDFBrick: AI apps cannot come in: {e}"); }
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
            let handler: Box<dyn Fn(tauri::ipc::Invoke) -> bool + Send + Sync> = Box::new(tauri::generate_handler![fonts::list_system_fonts, fonts::read_font, office::office_to_pdf, files::startup_paths, files::read_file, files::file_key, files::cut_save, files::cut_save_end, files::saves_done, files::saves_from, files::pick_files, files::import_recent, files::forget_opened, files::context_menu, files::open_link, files::pdf_reader, files::open_pdf_link, files::show_in_folder, acrobat::has_acrobat, acrobat::open_in_acrobat, acrobat::open_with, rights::rights_call, rights::rights_keep, rights::rights_kept, rights::rights_device, incoming::incoming_new, incoming::incoming_write, incoming::incoming_done, incoming::incoming_drop, ai::ai_save_key, ai::ai_has_key, ai::ai_addresses, ai::ai_forget_address, ai::ai_ask_first_get, ai::ai_ask_first_set, ai::ai_dont_send, ai::ai_cancel, ai::ai_ask, ai::ai_models, ai::ai_shown, ai::ai_answer, ai::ai_exe_path, skill::skill_state, hidden::ai_hidden_get, hidden::ai_hidden_set, hidden::ai_hidden_show, review::review_get, review::review_original, review::review_done, cli::cli_review, skill::skill_set, agents::agents_get, agents::agents_allow, agents::agents_add_folder, agents::agents_drop_folder, files::save_to, files::save_as, files::pick_save, files::save_picked, files::forget_pick, audience::open_audience, audience::close_audience, files::read_stamp, files::file_stamp, files::file_owner, files::claim_file, files::release_file, files::save_beside, files::allow_again, watch::pick_watch_folder, watch::list_watch_folder, watch::read_watch_file, watch::write_watch_file, watch::forget_watch_folder, together::together_folders, together::together_pick, together::together_forget, together::together_records, together::together_files, together::together_read, together::together_write, site::pick_site_folder, site::list_site_files, site::read_site_file, site::write_site_file, site::finish_site_files, site::open_site_page, archive::archive_open, archive::archive_read, archive::archive_new, archive::archive_add, archive::archive_copy, archive::archive_drop, archive::archive_done, asklang::ask_languages, asklang::ask_languages_open, aiswitch::ai_switch_get, aiswitch::ai_switch_set, index::search_folders, index::add_search_folder, index::remove_search_folder, index::known_folders, index::add_known_folder, index::trash_search_file, index::look_search_file, index::rename_search_file, index::list_search_files, index::read_search_file, pageview::show_page, pageview::open_page, pageview::spell_in, print::list_printers, print::list_jobs, print::cancel_job, print::print_pdf, scan::scan_page, cli::cli_input, cli::cli_output, cli::cli_done, taskicon::set_task_icon, bricks::brick_disk, bricks::brick_read, bricks::brick_write, tray::set_tray, tray::set_autostart, meaning::meaning_read, meaning::meaning_ready, meaning::pack_read, tray::tray_stay, tray::tray_hides, kept::kept_list, kept::kept_read, kept::kept_restore, kept::kept_forget, cli::cli_name, cli::cli_part, cli::flow_ask]);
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
            tauri::RunEvent::Exit => {
                agents::close();
                /* (the window is gone, but a save that writes into its file is never ended half way) */
                #[cfg(target_os = "linux")]
                files::writes_done(true);
                files::release_all()
            }
            _ => {}
        }),
        // a start that fails (most often WebView2 missing or broken) ends with a message and exit code 2, not a crash
        Err(e) => {
            cli::finish("", &format!("PDFBrick could not start: {e}. If this mentions WebView2, install the Microsoft Edge WebView2 Runtime and try again.
"), 2);
        }
    }
}
