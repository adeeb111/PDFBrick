//! Printing from the desktop app, without administrator rights.
//!
//! The printers come from Windows' own list (EnumPrinters) with what each one can do (DeviceCapabilities): paper
//! sizes, two-sided printing, colour, collating and the most copies. The print-ready PDF the page builds is printed by
//! WebView2's own PDF viewer in a hidden window, with the printer, copies, two-sided, collate and colour set here, so
//! text and drawings reach the printer as vector, not as pictures. Jobs in a printer's queue can be listed and the
//! person's own jobs cancelled. On Linux all of it goes through CUPS (print_linux.rs). On other systems these report that
//! native printing is not available and the page prints through the system print window instead.

use serde::{Deserialize, Serialize};
use tauri::ipc::Request;

#[cfg(target_os = "linux")]
#[path = "print_linux.rs"]
mod linux;

#[derive(Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Paper {
    name: String,
    /// width and height in tenths of a millimetre, as Windows gives them
    w: i32,
    h: i32,
}

#[derive(Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Printer {
    name: String,
    is_default: bool,
    duplex: bool,
    colour: bool,
    collate: bool,
    max_copies: i32,
    papers: Vec<Paper>,
    jobs: u32,
    /// one found on the network that has not said yet what it can do: the page asks it when it is chosen
    #[cfg(target_os = "linux")]
    unknown: bool,
    /// the edge it leaves unprinted, in tenths of a millimetre
    #[cfg(target_os = "linux")]
    margin: i32,
    /// the paper it uses when it is told none: the one that is in it, mostly
    #[cfg(target_os = "linux")]
    usual: Option<Paper>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Job {
    id: u32,
    document: String,
    status: String,
    pages: u32,
    printed: u32,
    mine: bool,
    /// it has left the queue a short while ago, for the print counter: the queue's window does not show it
    #[cfg(target_os = "linux")]
    over: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(not(any(windows, target_os = "linux")), allow(dead_code))]
pub struct Settings {
    printer: String,
    copies: i32,
    /// "off", "long" or "short"
    duplex: String,
    collate: bool,
    gray: bool,
    /// the job's name in the printer queue
    name: String,
    /// the width and height of the paper every sheet fits on, in tenths of a millimetre (src/print/native.ts chooses it
    /// from the printer's)
    #[cfg(target_os = "linux")]
    #[serde(default)]
    sheet: Option<[i32; 2]>,
    /// "draft", "normal" or "high"
    #[cfg(target_os = "linux")]
    #[serde(default)]
    quality: String,
}

/// These three are async: a network printer's driver can take seconds to answer, which froze the window.
/// `only` (Linux): that printer alone, asked what it can do, as one on the network has not said it yet.
#[tauri::command]
pub async fn list_printers(only: Option<String>) -> Result<Vec<Printer>, String> {
    #[cfg(not(target_os = "linux"))]
    let _ = only;
    #[cfg(windows)]
    return crate::limits::within(crate::limits::LIST, Err("The printers are not answering. Try again in a moment.".into()), win::printers).await;
    #[cfg(target_os = "linux")]
    return crate::limits::within(crate::limits::LIST, Err("CUPS is not answering.".into()), move || only.map_or_else(linux::printers, |n| linux::printer(&n))).await;
    #[cfg(not(any(windows, target_os = "linux")))]
    Err("Printing straight to a printer is only in the Windows and Linux apps.".into())
}

#[tauri::command]
pub async fn list_jobs(printer: String) -> Result<Vec<Job>, String> {
    #[cfg(windows)]
    return crate::limits::within(crate::limits::LIST, Err("The printer is not answering.".into()), move || win::jobs(&printer)).await;
    #[cfg(target_os = "linux")]
    return crate::limits::within(crate::limits::LIST, Err("The printer is not answering.".into()), move || linux::jobs(&printer)).await;
    #[cfg(not(any(windows, target_os = "linux")))]
    { let _ = printer; Err("Not available on this system.".into()) }
}

#[tauri::command]
pub async fn cancel_job(printer: String, id: u32) -> Result<(), String> {
    #[cfg(windows)]
    return crate::limits::within(crate::limits::LIST, Err("The printer is not answering.".into()), move || win::cancel(&printer, id)).await;
    #[cfg(target_os = "linux")]
    return crate::limits::within(crate::limits::LIST, Err("The printer is not answering.".into()), move || linux::cancel(&printer, id)).await;
    #[cfg(not(any(windows, target_os = "linux")))]
    { let _ = (printer, id); Err("Not available on this system.".into()) }
}

/// Prints the PDF in the request body with the settings in the x-settings header (percent-encoded JSON).
#[tauri::command]
pub async fn print_pdf(app: tauri::AppHandle, request: Request<'_>) -> Result<String, String> {
    let bytes = crate::files::pdf_body(&request)?;
    let raw = request.headers().get("x-settings").and_then(|v| v.to_str().ok()).ok_or("No print settings were given.")?;
    let settings: Settings = serde_json::from_str(&crate::files::percent_decode(raw)?).map_err(|e| e.to_string())?;
    #[cfg(windows)]
    return win::print(app, bytes, settings).await;
    #[cfg(target_os = "linux")]
    { let _ = app; return linux::print(bytes, settings).await; }
    #[cfg(not(any(windows, target_os = "linux")))]
    { let _ = (app, bytes, settings); Err("Printing straight to a printer is only in the Windows and Linux apps.".into()) }
}

/// The two-sided setting a printer is given: "long" or "short" only when it can print both sides, "off" otherwise
/// (and for anything unknown).
#[cfg_attr(not(any(windows, target_os = "linux")), allow(dead_code))]
fn duplex_for(asked: &str, can: bool) -> &'static str {
    match asked {
        "long" if can => "long",
        "short" if can => "short",
        _ => "off",
    }
}

/// The copies a printer is sent: 1 to 999, whatever the page asked for.
#[cfg_attr(not(any(windows, target_os = "linux")), allow(dead_code))]
fn copies(asked: i32) -> i32 { asked.clamp(1, 999) }

/// A print file's name (without .pdf), unique even for two jobs started in the same instant: the process, the time
/// and a count.
#[cfg_attr(not(any(windows, target_os = "linux")), allow(dead_code))]
fn job_id(process: u32) -> String {
    static N: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
    let nanos = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0);
    format!("job-{process}-{nanos}-{}", N.fetch_add(1, std::sync::atomic::Ordering::Relaxed))
}

/// Print files left by a run that was stopped mid-print (closed, crashed, the PC turned off). Only job-*.pdf files, and
/// the job-*.home folders `lp` is given on Linux, over an hour old: a job is handed over or given up well within that (the longest wait is ten minutes).
#[cfg_attr(not(any(windows, target_os = "linux")), allow(dead_code))]
fn sweep(dir: &std::path::Path) {
    let Ok(list) = std::fs::read_dir(dir) else { return };
    for e in list.flatten() {
        let name = e.file_name().to_string_lossy().to_string();
        let home = name.ends_with(".home");
        if !name.starts_with("job-") || !(home || name.ends_with(".pdf")) { continue; }
        let old = e.metadata().ok().filter(|m| if home { m.is_dir() } else { m.is_file() }).and_then(|m| m.modified().ok()).and_then(|t| t.elapsed().ok()).is_some_and(|d| d.as_secs() > 3600);
        /* (what a link in it names stays: only the link goes) */
        if old { let _ = if home { std::fs::remove_dir_all(e.path()) } else { std::fs::remove_file(e.path()) }; }
    }
}

/// Whether a printer the page names is one of this PC's (Windows' own list), so no other name is ever opened.
#[cfg_attr(not(any(windows, target_os = "linux")), allow(dead_code))]
fn listed(name: &str, names: &[String]) -> bool { !name.is_empty() && names.iter().any(|n| n.eq_ignore_ascii_case(name)) }
#[cfg_attr(not(windows), allow(dead_code))]
const NOT_LISTED: &str = "That is not a printer on this PC.";

#[cfg(test)]
mod tests {
    use super::{copies, duplex_for, job_id, sweep};

    #[test]
    fn copies_stay_in_range() {
        assert_eq!(copies(0), 1);
        assert_eq!(copies(-5), 1);
        assert_eq!(copies(3), 3);
        assert_eq!(copies(1_000_000), 999);
    }

    #[test]
    fn print_files_get_unique_names_and_fresh_ones_are_kept() {
        let ids: std::collections::HashSet<String> = (0..1000).map(|_| job_id(7)).collect();
        assert_eq!(ids.len(), 1000);
        assert!(ids.iter().all(|i| i.starts_with("job-7-")));
        let dir = std::env::temp_dir().join(format!("pdfbrick-print-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("job-1-2-0.pdf"), b"x").unwrap();
        std::fs::write(dir.join("notes.txt"), b"x").unwrap();
        std::fs::write(dir.join("job-1-1-0.pdf"), b"x").unwrap();
        let two_hours_ago = std::time::SystemTime::now() - std::time::Duration::from_secs(7200);
        std::fs::OpenOptions::new().write(true).open(dir.join("job-1-1-0.pdf")).unwrap().set_modified(two_hours_ago).unwrap();
        sweep(&dir);
        assert!(!dir.join("job-1-1-0.pdf").exists(), "one left by a stopped run goes");
        assert!(dir.join("job-1-2-0.pdf").exists(), "a job that may still be printing stays");
        assert!(dir.join("notes.txt").exists());
        /* (a folder's age cannot be set everywhere: a fresh one stays, and on Linux an old one goes) */
        std::fs::create_dir_all(dir.join("job-1-1-0.home").join(".cups")).unwrap();
        sweep(&dir);
        assert!(dir.join("job-1-1-0.home").exists(), "one lp may still use stays");
        #[cfg(target_os = "linux")]
        {
            std::fs::File::open(dir.join("job-1-1-0.home")).unwrap().set_modified(two_hours_ago).unwrap();
            sweep(&dir);
            assert!(!dir.join("job-1-1-0.home").exists() && dir.join("notes.txt").exists());
        }
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn only_this_pcs_printers_are_opened() {
        /* the page named any printer: "\\server\x" made Windows connect to that computer (and offer it the person's
           sign-in) from an app whose page has no network at all */
        let names = vec!["Office Laser".to_string(), r"\\print01\Floor 2".to_string()];
        assert!(super::listed("office laser", &names) && super::listed(r"\\PRINT01\floor 2", &names));
        assert!(!super::listed(r"\\elsewhere.example\x", &names) && !super::listed("", &names));
        #[cfg(windows)]
        for bad in [r"\\192.0.2.1\nope", r"\\?\C:\Windows\notepad.exe", "No such printer of PDFBrick's"] {
            assert!(super::win::jobs(bad).err().unwrap_or_default().contains("not a printer on this PC"), "{bad}");
            assert!(super::win::cancel(bad, 1).err().unwrap_or_default().contains("not a printer on this PC"), "{bad}");
        }
    }

    #[test]
    fn one_sided_printers_get_one_sided_jobs() {
        assert_eq!(duplex_for("long", false), "off");
        assert_eq!(duplex_for("short", false), "off");
        assert_eq!(duplex_for("long", true), "long");
        assert_eq!(duplex_for("short", true), "short");
        assert_eq!(duplex_for("sideways", true), "off");
    }
}

#[cfg(windows)]
mod win {
    use super::{Job, Paper, Printer, Settings};
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::{mpsc, Arc};
    use std::time::{Duration, Instant};
    use tauri::{Manager, WebviewUrl, WebviewWindowBuilder};
    use webview2_com::Microsoft::Web::WebView2::Win32::*;
    use webview2_com::{NavigationCompletedEventHandler, PrintCompletedHandler};
    use windows::core::{Interface, HSTRING, PCWSTR, PWSTR};
    use windows::Win32::Graphics::Printing::*;
    use windows::Win32::Storage::Xps::*;

    fn wide(s: &str) -> Vec<u16> { s.encode_utf16().chain(Some(0)).collect() }

    /// A buffer for Windows to fill with structs: u64-backed so the structs read from it are properly aligned (a plain
    /// byte vector is not, and reading a JOB_INFO_1W out of one is undefined behaviour).
    struct Aligned(Vec<u64>, usize);
    impl Aligned {
        fn new(bytes: u32) -> Self { Aligned(vec![0u64; (bytes as usize).div_ceil(8).max(1)], bytes as usize) }
        fn bytes(&mut self) -> &mut [u8] { unsafe { std::slice::from_raw_parts_mut(self.0.as_mut_ptr() as *mut u8, self.1) } }
        fn ptr(&self) -> *const u8 { self.0.as_ptr() as *const u8 }
    }

    /// Calls an Enum*W function that is asked for its size first, again with a bigger buffer if the list grew in between
    /// (a job was added to the queue, a printer connected).
    fn enumerate(mut call: impl FnMut(Option<&mut [u8]>, &mut u32, &mut u32) -> windows::core::Result<()>) -> Result<(Aligned, u32), String> {
        let (mut need, mut count) = (0u32, 0u32);
        let _ = call(None, &mut need, &mut count);
        for _ in 0..4 {
            if need == 0 { return Ok((Aligned::new(0), 0)); }
            let mut buf = Aligned::new(need + 1024);
            match call(Some(buf.bytes()), &mut need, &mut count) {
                Ok(()) => return Ok((buf, count)),
                Err(e) if e.code() == windows::Win32::Foundation::ERROR_INSUFFICIENT_BUFFER.to_hresult() => continue,
                Err(e) => return Err(e.to_string()),
            }
        }
        Err("The list kept changing while it was being read. Try again.".into())
    }

    unsafe fn read(p: PWSTR) -> String { if p.is_null() { String::new() } else { p.to_string().unwrap_or_default() } }

    fn default_name() -> String {
        let mut len = 0u32;
        unsafe {
            let _ = GetDefaultPrinterW(None, &mut len);
            if len == 0 { return String::new(); }
            let mut buf = vec![0u16; len as usize];
            if GetDefaultPrinterW(Some(PWSTR(buf.as_mut_ptr())), &mut len).as_bool() { String::from_utf16_lossy(&buf[..len.saturating_sub(1) as usize]) } else { String::new() }
        }
    }

    /// One capability as a count (DC_DUPLEX, DC_COPIES …); -1 when the driver does not say.
    fn cap(name: &[u16], what: PRINTER_DEVICE_CAPABILITIES) -> i32 {
        unsafe { DeviceCapabilitiesW(PCWSTR(name.as_ptr()), PCWSTR::null(), what, None, None) }
    }

    fn papers(name: &[u16]) -> Vec<Paper> {
        let n = cap(name, DC_PAPERNAMES);
        if n <= 0 || n > 512 { return vec![]; }
        let mut names = vec![0u16; n as usize * 64];
        let mut sizes = vec![0i32; n as usize * 2];
        unsafe {
            if DeviceCapabilitiesW(PCWSTR(name.as_ptr()), PCWSTR::null(), DC_PAPERNAMES, Some(PWSTR(names.as_mut_ptr())), None) <= 0 { return vec![]; }
            if DeviceCapabilitiesW(PCWSTR(name.as_ptr()), PCWSTR::null(), DC_PAPERSIZE, Some(PWSTR(sizes.as_mut_ptr() as *mut u16)), None) <= 0 { return vec![]; }
        }
        (0..n as usize).map(|i| {
            let slot = &names[i * 64..i * 64 + 64];
            let end = slot.iter().position(|&c| c == 0).unwrap_or(64);
            Paper { name: String::from_utf16_lossy(&slot[..end]), w: sizes[i * 2], h: sizes[i * 2 + 1] }
        }).filter(|p| !p.name.is_empty() && p.w > 0 && p.h > 0).collect()
    }

    /// The names of this PC's printers, as Windows lists them (its own and the ones it is connected to).
    fn names() -> Result<Vec<String>, String> {
        let flags = PRINTER_ENUM_LOCAL | PRINTER_ENUM_CONNECTIONS;
        let (buf, count) = enumerate(|b, need, count| unsafe { EnumPrintersW(flags, PCWSTR::null(), 4, b, need, count) })?;
        let infos = unsafe { std::slice::from_raw_parts(buf.ptr() as *const PRINTER_INFO_4W, count as usize) };
        Ok(infos.iter().map(|i| unsafe { read(i.pPrinterName) }).filter(|n| !n.is_empty()).collect())
    }
    /// A printer the page names, only when it is one of this PC's: any other name ("\\server\x") is never opened, so
    /// Windows never connects to another computer for it.
    pub(super) fn check(name: &str) -> Result<(), String> {
        if super::listed(name, &names()?) { Ok(()) } else { Err(super::NOT_LISTED.into()) }
    }

    /// How long the printers' drivers may take, together (seconds).
    const ANSWER: u64 = 10;
    pub fn printers() -> Result<Vec<Printer>, String> {
        let def = default_name();
        /* each printer's driver is asked on a thread of its own, all for the same few seconds: one that does not answer (an
           offline network printer) is listed as able to do everything, and took every other printer with it before */
        let (tx, rx) = std::sync::mpsc::channel();
        let mut out: Vec<Printer> = vec![];
        for name in names()? {
            let (tx, me) = (tx.clone(), out.len());
            out.push(Printer { is_default: name == def, duplex: true, colour: true, collate: true, max_copies: 1, papers: vec![], jobs: 0, name: name.clone() });
            std::thread::spawn(move || {
                let w = wide(&name);
                let _ = tx.send((me, Printer {
                    is_default: false,
                    duplex: cap(&w, DC_DUPLEX) == 1,
                    colour: cap(&w, DC_COLORDEVICE) == 1,
                    collate: cap(&w, DC_COLLATE) == 1,
                    max_copies: cap(&w, DC_COPIES).max(1),
                    papers: papers(&w),
                    jobs: jobs_of(&name).map(|j| j.len() as u32).unwrap_or(0),
                    name,
                }));
            });
        }
        drop(tx);
        let until = std::time::Instant::now() + std::time::Duration::from_secs(ANSWER);
        while let Ok((me, p)) = rx.recv_timeout(until.saturating_duration_since(std::time::Instant::now())) { out[me] = Printer { is_default: out[me].is_default, ..p }; }
        // the default printer first, then by name
        out.sort_by(|a, b| b.is_default.cmp(&a.is_default).then(a.name.to_lowercase().cmp(&b.name.to_lowercase())));
        Ok(out)
    }

    struct Handle(PRINTER_HANDLE);
    impl Drop for Handle { fn drop(&mut self) { unsafe { let _ = ClosePrinter(self.0); } } }
    fn open(name: &str) -> Result<Handle, String> {
        let w = wide(name);
        let mut h = PRINTER_HANDLE::default();
        unsafe { OpenPrinterW(PCWSTR(w.as_ptr()), &mut h, None).map_err(|e| e.to_string())?; }
        Ok(Handle(h))
    }

    fn status_words(s: u32, text: String) -> String {
        if !text.is_empty() { return text; }
        let parts: &[(u32, &str)] = &[(JOB_STATUS_PAUSED, "Paused"), (JOB_STATUS_ERROR, "Error"), (JOB_STATUS_DELETING, "Cancelling"), (JOB_STATUS_SPOOLING, "Getting ready"), (JOB_STATUS_PRINTING, "Printing"), (JOB_STATUS_OFFLINE, "Printer offline"), (JOB_STATUS_PAPEROUT, "Out of paper"), (JOB_STATUS_PRINTED, "Printed"), (JOB_STATUS_BLOCKED_DEVQ, "Blocked"), (JOB_STATUS_USER_INTERVENTION, "Needs attention")];
        let words: Vec<&str> = parts.iter().filter(|(b, _)| s & b != 0).map(|(_, w)| *w).collect();
        if words.is_empty() { "Waiting".into() } else { words.join(", ") }
    }

    pub fn jobs(printer: &str) -> Result<Vec<Job>, String> {
        check(printer)?;
        jobs_of(printer)
    }
    fn jobs_of(printer: &str) -> Result<Vec<Job>, String> {
        let h = open(printer)?;
        let (buf, count) = enumerate(|b, need, count| unsafe { EnumJobsW(h.0, 0, 10_000, 1, b, need, count) })?;
        let me = std::env::var("USERNAME").unwrap_or_default().to_lowercase();
        let list = unsafe { std::slice::from_raw_parts(buf.ptr() as *const JOB_INFO_1W, count as usize) };
        Ok(list.iter().map(|j| unsafe { Job {
            id: j.JobId,
            document: read(j.pDocument),
            status: status_words(j.Status, read(j.pStatus)),
            pages: j.TotalPages,
            printed: j.PagesPrinted,
            mine: read(j.pUserName).to_lowercase() == me,
        } }).collect())
    }

    /// Cancels a job. Windows lets anyone cancel their own jobs; others need the printer's manager, and say so.
    pub fn cancel(printer: &str, id: u32) -> Result<(), String> {
        check(printer)?;
        let h = open(printer)?;
        let ok = unsafe { SetJobW(h.0, id, 0, None, JOB_CONTROL_DELETE) };
        if ok.as_bool() { return Ok(()); }
        // a job that finished (or was cancelled elsewhere) while the list was open is not an error
        if jobs_of(printer).map(|l| !l.iter().any(|j| j.id == id)).unwrap_or(false) { return Ok(()); }
        Err("Windows did not let this job be cancelled. It may belong to someone else; the printer's manager can cancel it.".into())
    }

    pub async fn print(app: tauri::AppHandle, bytes: Vec<u8>, s: Settings) -> Result<String, String> {
        // the print-ready PDF in the temp folder under a name nobody else picks; removed when the job is handed over.
        // Ones left by a run that was stopped mid-print are removed on the way.
        let dir = std::env::temp_dir().join("PDFBrick-print");
        let id = super::job_id(std::process::id());
        let file = dir.join(format!("{id}.pdf"));
        let (to_write, printer) = (file.clone(), s.printer.clone());
        crate::files::off_thread(move || {
            /* (none named: Windows' default printer) */
            if !printer.is_empty() { check(&printer)?; }
            std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
            super::sweep(&dir);
            std::fs::write(&to_write, &bytes).map_err(|e| e.to_string())
        }).await?;
        let result = run(&app, &file, &s, &id).await;
        let _ = std::fs::remove_file(&file);
        result
    }

    async fn run(app: &tauri::AppHandle, file: &std::path::Path, s: &Settings, id: &str) -> Result<String, String> {
        let url = tauri::Url::from_file_path(file).map_err(|_| "The print file could not be opened.".to_string())?;
        let label = format!("print-{id}");
        let win = WebviewWindowBuilder::new(app, &label, WebviewUrl::External(url))
            .title(&s.name)
            .visible(false)
            .skip_taskbar(true)
            .build()
            .map_err(|e| e.to_string())?;
        let close = |w: &tauri::WebviewWindow| { let _ = w.destroy(); };

        // wait until the PDF viewer has the file
        let loaded = Arc::new(AtomicBool::new(false));
        // set when the viewer could not be reached at all: no point waiting for it to load
        let failed = Arc::new(AtomicBool::new(false));
        let (flag, broke) = (loaded.clone(), failed.clone());
        win.with_webview(move |pw| unsafe {
            let mut token = 0i64;
            let (f, b) = (flag.clone(), broke.clone());
            // a navigation that failed (the file could not be loaded) is never printed: an empty or error page would go
            // to the printer
            let hooked = pw.controller().CoreWebView2().and_then(|core| core.add_NavigationCompleted(&NavigationCompletedEventHandler::create(Box::new(move |_, args| {
                let mut ok = windows::core::BOOL::default();
                let went = args.is_some_and(|a| a.IsSuccess(&mut ok).is_ok() && ok.as_bool());
                if went { f.store(true, Ordering::SeqCst); } else { b.store(true, Ordering::SeqCst); }
                Ok(())
            })), &mut token));
            if hooked.is_err() { broke.store(true, Ordering::SeqCst); }
        }).map_err(|e| { close(&win); e.to_string() })?;
        let start = Instant::now();
        while !loaded.load(Ordering::SeqCst) {
            if failed.load(Ordering::SeqCst) { close(&win); return Err("The print file could not be opened for printing.".into()); }
            if start.elapsed() > Duration::from_secs(30) { close(&win); return Err("The print file did not open in time.".into()); }
            pause(150).await;
        }
        // The viewer lays the pages out after the navigation finishes. WebView2 gives no signal for that: its PDF viewer
        // is a built-in page that scripts cannot reach and that sends no event when it is drawn, so a short fixed wait
        // stays, so the job is not sent before the pages are drawn.
        pause(1200).await;

        let (tx, rx) = mpsc::channel::<Result<String, String>>();
        // a printer that prints one side only is never sent a two-sided job, whatever the page asked for
        let can_duplex = s.printer.is_empty() || cap(&wide(&s.printer), DC_DUPLEX) == 1;
        let duplex = super::duplex_for(&s.duplex, can_duplex).to_string();
        let (printer, copies, collate, gray) = (s.printer.clone(), super::copies(s.copies), s.collate, s.gray);
        win.with_webview(move |pw| unsafe {
            let go = || -> windows::core::Result<()> {
                let core = pw.controller().CoreWebView2()?.cast::<ICoreWebView2_16>()?;
                let env = pw.environment().cast::<ICoreWebView2Environment6>()?;
                let ps = env.CreatePrintSettings()?;
                let ps2 = ps.cast::<ICoreWebView2PrintSettings2>()?;
                ps.SetShouldPrintBackgrounds(true)?;
                ps.SetShouldPrintHeaderAndFooter(false)?;
                ps.SetScaleFactor(1.0)?;
                if !printer.is_empty() { ps2.SetPrinterName(&HSTRING::from(printer.as_str()))?; }
                ps2.SetCopies(copies)?;
                ps2.SetDuplex(match duplex.as_str() { "long" => COREWEBVIEW2_PRINT_DUPLEX_TWO_SIDED_LONG_EDGE, "short" => COREWEBVIEW2_PRINT_DUPLEX_TWO_SIDED_SHORT_EDGE, _ => COREWEBVIEW2_PRINT_DUPLEX_ONE_SIDED })?;
                ps2.SetCollation(if collate { COREWEBVIEW2_PRINT_COLLATION_COLLATED } else { COREWEBVIEW2_PRINT_COLLATION_UNCOLLATED })?;
                ps2.SetColorMode(if gray { COREWEBVIEW2_PRINT_COLOR_MODE_GRAYSCALE } else { COREWEBVIEW2_PRINT_COLOR_MODE_COLOR })?;
                let tx2 = tx.clone();
                core.Print(&ps, &PrintCompletedHandler::create(Box::new(move |err, status| {
                    let r = match (err, status) {
                        (Ok(()), COREWEBVIEW2_PRINT_STATUS_SUCCEEDED) => Ok("Sent to the printer.".to_string()),
                        (Ok(()), COREWEBVIEW2_PRINT_STATUS_PRINTER_UNAVAILABLE) => Err("That printer is not available. Check it is on and connected.".to_string()),
                        (Ok(()), _) => Err("The printer did not take the job.".to_string()),
                        (Err(e), _) => Err(e.to_string()),
                    };
                    let _ = tx2.send(r);
                    Ok(())
                })))?;
                Ok(())
            };
            if let Err(e) = go() { let _ = tx.send(Err(format!("This version of Windows cannot print this way ({e}).", e = e.message()))); }
        }).map_err(|e| { close(&win); e.to_string() })?;

        // the job is handed to Windows' print queue within a few seconds for most documents; large ones take longer
        let start = Instant::now();
        let result = loop {
            match rx.try_recv() {
                Ok(r) => break r,
                Err(mpsc::TryRecvError::Disconnected) => break Err("The print job stopped unexpectedly.".into()),
                Err(mpsc::TryRecvError::Empty) => {
                    if start.elapsed() > Duration::from_secs(600) { break Err("The printer took too long to accept the job.".into()); }
                    pause(200).await;
                }
            }
        };
        if let Some(w) = app.get_webview_window(&label) { close(&w); }
        result
    }

    async fn pause(ms: u64) {
        let (tx, rx) = oneshot();
        std::thread::spawn(move || { std::thread::sleep(Duration::from_millis(ms)); let _ = tx.send(()); });
        let _ = rx.await;
    }
    fn oneshot() -> (futures_channel_lite::Sender, futures_channel_lite::Receiver) { futures_channel_lite::channel() }

    /// A one-shot "done" signal that can be awaited, without adding an async runtime dependency.
    mod futures_channel_lite {
        use std::future::Future;
        use std::pin::Pin;
        use std::sync::{Arc, Mutex};
        use std::task::{Context, Poll, Waker};
        #[derive(Default)]
        struct State { done: bool, waker: Option<Waker> }
        pub struct Sender(Arc<Mutex<State>>);
        pub struct Receiver(Arc<Mutex<State>>);
        pub fn channel() -> (Sender, Receiver) { let s = Arc::new(Mutex::new(State::default())); (Sender(s.clone()), Receiver(s)) }
        impl Sender { pub fn send(self, _: ()) -> Result<(), ()> { let mut s = self.0.lock().map_err(|_| ())?; s.done = true; if let Some(w) = s.waker.take() { w.wake(); } Ok(()) } }
        impl Future for Receiver {
            type Output = ();
            fn poll(self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<()> {
                let mut s = match self.0.lock() { Ok(s) => s, Err(_) => return Poll::Ready(()) };
                if s.done { Poll::Ready(()) } else { s.waker = Some(cx.waker().clone()); Poll::Pending }
            }
        }
    }
}
