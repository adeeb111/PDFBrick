// pdfbrick.exe run TOOL in.pdf [more.pdf …] [--setting value …] [--with FILE] [-o OUT] (Adeeb 2026-11-30).
// Runs one tool with no window and prints what it says; the exit code is 0 (done), 1 (the tool could not, or a
// question was answered no) or 2 (the command line was wrong). The paths stay here: the page gets only the files'
// bytes (cli_input) and hands results back (cli_output), which are written only where -o says, or beside the first
// input, and never over a file that is there (unless -o names that one file). It never starts another program, and
// it keeps its own browser data, so an open PDFBrick and its settings are not touched.

use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::ipc::{Request, Response};
use tauri::{AppHandle, Manager};

const MAX_BYTES: u64 = 512 * 1024 * 1024;
/// A run that never ends (a tool waiting on something) is stopped, so a script is never stuck.
const LIMIT_MINUTES: u64 = 30;

pub const USAGE: &str = "PDFBrick on the command line

  pdfbrick tools                          lists the tools
  pdfbrick run TOOL --help                lists a tool's settings
  pdfbrick run TOOL FILE.pdf [FILE.pdf …] [--setting value …] [-o OUT]

  -o OUT        a file (one input, one result) or a folder (ends with \\, or already there)
                without -o, results go beside the first file, as new files
  --with FILE   another file the tool needs (merge, overlay, images to PDF)
  --yes         answers yes when the tool asks (removing pages, for example)

Examples
  pdfbrick run compress bill.pdf --level high -o bill-small.pdf
  pdfbrick run grayscale *.pdf -o C:\\Printouts\\
  pdfbrick run ocr scan.pdf --lang fra -o scan-searchable.pdf

PDFBrick never overwrites a file it was not told to, and does not start other programs.
In a PowerShell script, wait for it like this:
  Start-Process pdfbrick -ArgumentList 'run compress in.pdf -o out.pdf' -Wait -PassThru
";

pub struct Job { pub mode: &'static str, pub tool: String, pub flags: Vec<String>, pub inputs: Vec<PathBuf>, pub withs: Vec<PathBuf>, pub out: Option<PathBuf> }
pub struct Cli { job: Job, written: Mutex<Vec<PathBuf>> }

pub enum Parsed { App, Usage(String, i32), Run(Job) }

fn is_dir_like(p: &Path) -> bool { p.is_dir() || p.to_string_lossy().ends_with(['\\', '/']) }

/// What the command line asks for. Anything that is not `run`, `tools` or `help` starts the app as usual (file names
/// from Explorer, --combine, --convert).
pub fn parse(args: &[String]) -> Parsed {
    let Some(verb) = args.get(1) else { return Parsed::App };
    match verb.as_str() {
        "help" | "--help" | "-h" | "/?" => Parsed::Usage(USAGE.into(), 0),
        "tools" => Parsed::Run(Job { mode: "tools", tool: String::new(), flags: vec![], inputs: vec![], withs: vec![], out: None }),
        "run" => {
            let Some(tool) = args.get(2).filter(|t| !t.starts_with('-')) else {
                return Parsed::Usage(format!("Say which tool: pdfbrick run TOOL FILE.pdf (pdfbrick tools lists them)\n\n{USAGE}"), 2);
            };
            let (mut flags, mut inputs, mut withs, mut out, mut help) = (vec![], vec![], vec![], None, false);
            let mut i = 3;
            while i < args.len() {
                let a = &args[i];
                let next = args.get(i + 1);
                match a.as_str() {
                    "-o" | "--out" => { let Some(o) = next else { return Parsed::Usage("-o needs a file or a folder".into(), 2) }; out = Some(PathBuf::from(o)); i += 1; }
                    "--with" => { let Some(w) = next else { return Parsed::Usage("--with needs a file".into(), 2) }; withs.push(PathBuf::from(w)); i += 1; }
                    "--help" => help = true,
                    _ if a.starts_with("--") => {
                        flags.push(a.clone());
                        // a value follows unless it is another flag or a file that is there (then it is an input)
                        if !a.contains('=') { if let Some(n) = next.filter(|n| !n.starts_with('-') && !Path::new(n).is_file()) { flags.push(n.clone()); i += 1; } }
                    }
                    _ => inputs.push(PathBuf::from(a)),
                }
                i += 1;
            }
            for p in inputs.iter().chain(withs.iter()) {
                match std::fs::metadata(p) {
                    Ok(m) if m.is_file() && m.len() <= MAX_BYTES => {}
                    Ok(m) if m.is_file() => return Parsed::Usage(format!("{} is larger than 512 MB", p.display()), 2),
                    _ => return Parsed::Usage(format!("{} is not a file that is there", p.display()), 2),
                }
            }
            if inputs.len() > 1 && out.as_deref().is_some_and(|o| !is_dir_like(o)) {
                return Parsed::Usage("with several files, -o must be a folder (end it with \\)".into(), 2);
            }
            if let Some(o) = out.as_deref() { if o.to_string_lossy().ends_with(['\\', '/']) && !o.is_dir() { return Parsed::Usage(format!("the folder {} is not there", o.display()), 2); } }
            Parsed::Run(Job { mode: if help { "help" } else { "run" }, tool: tool.clone(), flags, inputs, withs, out })
        }
        _ => Parsed::App,
    }
}

/// Prints to the console PDFBrick was started from (it has none of its own).
fn print(out: &str, err: &str) {
    attach_console();
    use std::io::Write;
    if !out.is_empty() { let _ = std::io::stdout().write_all(out.as_bytes()); let _ = std::io::stdout().flush(); }
    if !err.is_empty() { let _ = std::io::stderr().write_all(err.as_bytes()); let _ = std::io::stderr().flush(); }
}
/// Prints and ends at once (before any window exists, or when a run is stopped).
pub fn finish(out: &str, err: &str, code: i32) -> ! { print(out, err); std::process::exit(code) }

#[cfg(windows)]
fn attach_console() {
    use windows::Win32::System::Console::{AttachConsole, ATTACH_PARENT_PROCESS};
    unsafe { let _ = AttachConsole(ATTACH_PARENT_PROCESS); }
}
#[cfg(not(windows))]
fn attach_console() {}

/// The hidden window that runs the job, with its own browser data, and a limit on how long it may take.
pub fn setup(app: &mut tauri::App, job: Job) -> Result<(), Box<dyn std::error::Error>> {
    let name = |p: &PathBuf| p.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
    let page = serde_json::json!({ "mode": job.mode, "tool": job.tool, "flags": job.flags, "inputs": job.inputs.iter().map(name).collect::<Vec<_>>(), "withs": job.withs.iter().map(name).collect::<Vec<_>>() });
    let script = format!("window.__PDFBRICK_CLI__ = {page};");
    // WebView2's own log lines would land in the console between the results
    if std::env::var_os("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS").is_none() { std::env::set_var("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS", "--log-level=3 --disable-logging"); }
    app.manage(Cli { job, written: Mutex::new(vec![]) });
    tauri::WebviewWindowBuilder::new(app, "main", tauri::WebviewUrl::default())
        .title("PDFBrick")
        .visible(false)
        .data_directory(std::env::temp_dir().join("PDFBrick-command-line"))
        .initialization_script(&script)
        .build()?;
    std::thread::spawn(|| {
        std::thread::sleep(std::time::Duration::from_secs(LIMIT_MINUTES * 60));
        finish("", &format!("Stopped: the run took longer than {LIMIT_MINUTES} minutes.\n"), 3);
    });
    Ok(())
}

fn job(app: &AppHandle) -> Result<tauri::State<'_, Cli>, String> { app.try_state::<Cli>().ok_or_else(|| "Only for pdfbrick run.".to_string()) }

/// An input file's bytes, by its place on the command line.
#[tauri::command]
pub fn cli_input(app: AppHandle, kind: String, index: usize) -> Result<Response, String> {
    let s = job(&app)?;
    let list = if kind == "with" { &s.job.withs } else { &s.job.inputs };
    let p = list.get(index).ok_or("No such file on the command line.")?;
    std::fs::read(p).map(Response::new).map_err(|e| format!("{}: {e}", p.display()))
}

/// A result: written where -o says (a file, or a folder), else beside the first input. A name that is there gets
/// " (2)", " (3)"…, except the one file -o names, which is replaced as asked. Returns the path written.
#[tauri::command]
pub fn cli_output(app: AppHandle, request: Request<'_>) -> Result<String, String> {
    let s = job(&app)?;
    let raw = request.headers().get("x-name").and_then(|v| v.to_str().ok()).ok_or("No file name was given.")?;
    let name = crate::files::percent_decode(raw)?;
    if name.is_empty() || name.starts_with('.') || name.contains(['/', '\\', ':', '\0']) { return Err("Not a plain file name.".into()); }
    let bytes = crate::files::body_bytes(&request)?;
    let mut written = s.written.lock().map_err(|_| "Busy.".to_string())?;
    let (target, exact) = match s.job.out.as_deref() {
        Some(o) if is_dir_like(o) => (o.join(&name), false),
        Some(o) => {
            if !written.is_empty() { return Err(format!("{name}: this tool made several files; give -o a folder (end it with \\)")); }
            (o.to_path_buf(), true)
        }
        None => (s.job.inputs.first().and_then(|p| p.parent()).map(|d| d.join(&name)).unwrap_or_else(|| PathBuf::from(&name)), false),
    };
    let target = if exact { target } else { free_name(&target) };
    std::fs::write(&target, &bytes).map_err(|e| format!("{}: {e}", target.display()))?;
    written.push(target.clone());
    Ok(target.display().to_string())
}

/// The path, or the first "name (n).ext" beside it that is free.
fn free_name(p: &Path) -> PathBuf {
    if !p.exists() { return p.to_path_buf(); }
    let stem = p.file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
    let ext = p.extension().map(|e| format!(".{}", e.to_string_lossy())).unwrap_or_default();
    (2..10000).map(|n| p.with_file_name(format!("{stem} ({n}){ext}"))).find(|c| !c.exists()).unwrap_or_else(|| p.to_path_buf())
}

/// The page is done: what it said is printed and PDFBrick ends with the code.
#[tauri::command]
pub fn cli_done(app: AppHandle, code: i32, out: String, err: String) {
    // the hidden window is closed properly (ending at once left WebView2 complaining in the console)
    if job(&app).is_ok() { print(&out, &err); app.exit(code); }
}
