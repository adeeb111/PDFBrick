// pdfbrick mcp: PDFBrick as an MCP server (Model Context Protocol), for AI apps on this PC (Claude Desktop, VS Code,
// others) to use PDFBrick's tools on the user's files. It speaks JSON-RPC over stdin and stdout, one message a line.
// Each tool call runs PDFBrick's own command line (pdfbrick run / check / tools) as a separate process, so it works
// exactly as `pdfbrick run` does: no window, nothing sent anywhere, and no file written over unless the call names
// it as the output. A tool that asks before it acts (removing pages, say) is only answered yes when the call says
// confirm: true.

use serde_json::{json, Map, Value};
use std::io::{BufRead, Read, Write};
use std::path::PathBuf;
use std::collections::HashMap;
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

const PROTOCOL: &str = "2025-06-18";
/// The most of a text read back in one answer (an AI app's context is limited too).
const MAX_TEXT: usize = 200_000;
/// Tool calls run at once: more are refused until one ends, so a burst of calls cannot use up the PC's memory.
const MAX_RUNNING: usize = 2;
/// The longest message taken from the AI app (a call names a few paths and settings).
const MAX_MESSAGE: usize = 1 << 20;
static BUSY: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);
/// A place taken among the MAX_RUNNING; given back when dropped.
struct Slot;
impl Slot {
    fn take() -> Option<Slot> {
        use std::sync::atomic::Ordering::SeqCst;
        BUSY.fetch_update(SeqCst, SeqCst, |n| (n < MAX_RUNNING).then_some(n + 1)).ok().map(|_| Slot)
    }
}
impl Drop for Slot { fn drop(&mut self) { BUSY.fetch_sub(1, std::sync::atomic::Ordering::SeqCst); } }
/// Protocol versions this server speaks; any other asked for is answered with the newest.
const VERSIONS: [&str; 3] = ["2025-06-18", "2025-03-26", "2024-11-05"];
/// Settings that are the command line's own, never a tool's: a call may not set them through `settings`.
const RESERVED: [&str; 8] = ["out", "o", "with", "timeout", "yes", "json", "help", "dry-run"];

fn tools() -> Value {
    json!([
        { "name": "list_tools", "title": "List PDFBrick tools",
          "description": "Lists PDFBrick's tools (id, name, what each does). Words narrow the list, e.g. \"compress\" or \"form\".",
          "inputSchema": { "type": "object", "properties": { "words": { "type": "string", "description": "Words to look for (optional)" } } },
          "annotations": { "readOnlyHint": true } },
        { "name": "tool_settings", "title": "A tool's settings",
          "description": "Shows the settings a PDFBrick tool takes on the command line, with their values.",
          "inputSchema": { "type": "object", "properties": { "tool": { "type": "string", "description": "Tool id from list_tools" } }, "required": ["tool"] },
          "annotations": { "readOnlyHint": true } },
        { "name": "read_text", "title": "Read a PDF's text",
          "description": "The text of a PDF on this PC, as Markdown (headings, lists, tables), read by PDFBrick. Scanned pages need OCR first (run_tool ocr).",
          "inputSchema": { "type": "object", "properties": { "file": { "type": "string", "description": "Full path of the PDF" } }, "required": ["file"] },
          "annotations": { "readOnlyHint": true } },
        { "name": "check_pdf", "title": "Check a PDF",
          "description": "Checks PDFs against conditions before they go out. Each condition passes or fails.",
          "inputSchema": { "type": "object", "properties": {
              "files": { "type": "array", "items": { "type": "string" }, "description": "Full paths of the PDFs" },
              "pages": { "type": "integer" }, "min_pages": { "type": "integer" }, "max_pages": { "type": "integer" },
              "contains": { "type": "array", "items": { "type": "string" }, "description": "Text that must be on a page" },
              "fonts_embedded": { "type": "boolean" }, "no_metadata": { "type": "boolean" }, "no_javascript": { "type": "boolean" },
              "signed": { "type": "boolean" }, "fields_filled": { "type": "boolean" }, "max_size": { "type": "string", "description": "e.g. 5MB" } },
            "required": ["files"] },
          "annotations": { "readOnlyHint": true } },
        { "name": "run_tool", "title": "Run a PDFBrick tool",
          "description": "Runs one PDFBrick tool on PDFs on this PC and writes the result as a new file (beside the first input, or at output). Never writes over a file unless output names that file. See tool_settings for a tool's settings.",
          "inputSchema": { "type": "object", "properties": {
              "tool": { "type": "string", "description": "Tool id from list_tools" },
              "files": { "type": "array", "items": { "type": "string" }, "description": "Full paths of the input files" },
              "settings": { "type": "object", "additionalProperties": { "type": ["string", "number", "boolean"] }, "description": "Setting name to value, as tool_settings lists them" },
              "with": { "type": "array", "items": { "type": "string" }, "description": "Other files the tool needs (merge, overlay)" },
              "output": { "type": "string", "description": "A file or folder for the result (optional)" },
              "confirm": { "type": "boolean", "description": "Answer yes when the tool asks before it acts (removing pages, say). Only with the person's agreement." } },
            "required": ["tool", "files"] },
          "annotations": { "destructiveHint": true, "idempotentHint": false } }
    ])
}

/// The command-line runs going on, so they can be stopped when the AI app goes away.
static RUNNING: Mutex<Option<HashMap<u32, Child>>> = Mutex::new(None);

fn cap(mut t: String) -> String {
    if t.len() > MAX_TEXT { let mut cut = MAX_TEXT; while !t.is_char_boundary(cut) { cut -= 1; } t.truncate(cut); t.push_str("\n[… the rest was left out]"); }
    t
}

/// Runs this PDFBrick's own command line, stopped after `limit`, and gives back what it printed and whether it went
/// well. Its error stream is given only when it did not (the web view's own notes are left out either way).
fn pdfbrick(args: &[String], limit: Duration) -> (String, bool) {
    let exe = match std::env::current_exe() { Ok(e) => e, Err(e) => return (format!("PDFBrick could not be found: {e}"), false) };
    let dir = std::env::temp_dir().join(format!("pdfbrick-mcp-out-{}-{}", std::process::id(), std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0)));
    let (out_path, err_path) = (dir.with_extension("out"), dir.with_extension("err"));
    /* (new files only: never one someone placed there first, such as a link to another file) */
    let fresh = |p: &PathBuf| std::fs::OpenOptions::new().write(true).create_new(true).open(p);
    let (Ok(out), Ok(err)) = (fresh(&out_path), fresh(&err_path)) else { return ("no room to run PDFBrick".into(), false) };
    let child = match Command::new(exe).args(args).stdin(Stdio::null()).stdout(out).stderr(err).spawn() { Ok(c) => c, Err(e) => return (format!("PDFBrick could not run: {e}"), false) };
    let pid = child.id();
    RUNNING.lock().unwrap().get_or_insert_with(HashMap::new).insert(pid, child);
    let start = Instant::now();
    let status = loop {
        let done = {
            let mut g = RUNNING.lock().unwrap();
            let Some(c) = g.as_mut().and_then(|m| m.get_mut(&pid)) else { break None };
            match c.try_wait() { Ok(Some(s)) => Some(Some(s)), Ok(None) if start.elapsed() > limit => { let _ = c.kill(); let _ = c.wait(); Some(None) } Ok(None) => None, Err(_) => Some(None) }
        };
        if let Some(s) = done { RUNNING.lock().unwrap().as_mut().map(|m| m.remove(&pid)); break s; }
        std::thread::sleep(Duration::from_millis(100));
    };
    let read = |p: &PathBuf| { let mut b = Vec::new(); if let Ok(f) = std::fs::File::open(p) { let _ = std::io::Read::read_to_end(&mut std::io::Read::take(f, (MAX_TEXT * 2) as u64), &mut b); } let _ = std::fs::remove_file(p); String::from_utf8_lossy(&b).into_owned() };
    let (text, err) = (read(&out_path), read(&err_path));
    let ok = status.map(|s| s.success()).unwrap_or(false);
    let mut text = text;
    if status.is_none() { text.push_str(&format!("\nStopped: it ran longer than {} minutes.", limit.as_secs() / 60)); }
    if !ok {
        let err: Vec<&str> = err.lines().filter(|l| !l.trim().is_empty() && !l.contains("libEGL") && !l.contains("Gtk-") && !l.contains("GLib")).collect();
        if !err.is_empty() { if !text.is_empty() { text.push('\n'); } text.push_str(&err.join("\n")); }
    }
    (cap(text.trim().to_string()), ok)
}

/// Stops every run still going (the AI app closed the connection).
fn stop_all() { if let Some(m) = RUNNING.lock().unwrap().as_mut() { for (_, c) in m.iter_mut() { let _ = c.kill(); } } }

fn strings(v: Option<&Value>) -> Vec<String> {
    v.and_then(|x| x.as_array()).map(|a| a.iter().filter_map(|s| s.as_str().map(String::from)).collect()).unwrap_or_default()
}

/// A path the call names: a full path, never something the command line would take as one of its own words.
fn path_ok(p: &str) -> bool { !p.is_empty() && !p.starts_with('-') && !p.contains(['\n', '\r']) && std::path::Path::new(p).is_absolute() }

fn call(name: &str, a: &Map<String, Value>) -> (String, bool) {
    let s = |k: &str| a.get(k).and_then(|v| v.as_str()).unwrap_or("").to_string();
    match name {
        "list_tools" => { let mut args = vec!["tools".to_string()]; args.extend(s("words").split_whitespace().filter(|w| !w.starts_with('-')).map(String::from)); pdfbrick(&args, Duration::from_secs(120)) }
        "tool_settings" => { let t = s("tool"); if !tool_ok(&t) { return ("tool is needed: an id from list_tools".into(), false); } pdfbrick(&["run".into(), t, "--help".into()], Duration::from_secs(120)) }
        "read_text" => {
            if !path_ok(&s("file")) { return ("file must be a full path".into(), false); }
            let f = PathBuf::from(s("file"));
            if !f.is_file() { return (format!("{} is not a file on this PC", f.display()), false); }
            let dir = std::env::temp_dir().join(format!("pdfbrick-mcp-{}-{}", std::process::id(), std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0)));
            if std::fs::create_dir_all(&dir).is_err() { return ("no room for the text".into(), false); }
            let out = dir.join("text.md");
            let (msg, ok) = pdfbrick(&["run".into(), "pdf-to-markdown".into(), f.to_string_lossy().into_owned(), "-o".into(), out.to_string_lossy().into_owned(), "--timeout".into(), "10m".into()], Duration::from_secs(11 * 60));
            let text = std::fs::read_dir(&dir).ok().and_then(|mut d| d.find_map(|e| e.ok().map(|e| e.path()))).and_then(|p| { let mut b = Vec::new(); std::io::Read::read_to_end(&mut std::io::Read::take(std::fs::File::open(p).ok()?, (MAX_TEXT + 8) as u64), &mut b).ok()?; Some(String::from_utf8_lossy(&b).into_owned()) });
            let _ = std::fs::remove_dir_all(&dir);
            match text {
                Some(mut t) if ok => { if t.len() > MAX_TEXT { let mut cut = MAX_TEXT; while !t.is_char_boundary(cut) { cut -= 1; } t.truncate(cut); t.push_str("\n\n[… the rest was left out: the text is longer than one answer can hold]"); } (t, true) }
                _ => (if msg.is_empty() { "the text could not be read".into() } else { msg }, false),
            }
        }
        "check_pdf" => {
            let files = strings(a.get("files"));
            if files.is_empty() || !files.iter().all(|f| path_ok(f)) { return ("files is needed: full paths".into(), false); }
            let mut args = vec!["check".to_string()];
            args.extend(files);
            for (k, flag) in [("pages", "--pages"), ("min_pages", "--min-pages"), ("max_pages", "--max-pages")] { if let Some(n) = a.get(k).and_then(|v| v.as_i64()) { args.push(flag.into()); args.push(n.to_string()); } }
            for c in strings(a.get("contains")) { if c.starts_with('-') || c.contains(['\n', '\r']) { return ("contains: a text may not start with - or hold a line break".into(), false); } args.push("--contains".into()); args.push(c); }
            for (k, flag) in [("fonts_embedded", "--fonts-embedded"), ("no_metadata", "--no-metadata"), ("no_javascript", "--no-javascript"), ("signed", "--signed"), ("fields_filled", "--fields-filled")] { if a.get(k).and_then(|v| v.as_bool()) == Some(true) { args.push(flag.into()); } }
            let size = s("max_size");
            if !size.is_empty() { if size.starts_with('-') || size.len() > 20 { return ("max_size: such as 5MB".into(), false); } args.push("--max-size".into()); args.push(size); }
            pdfbrick(&args, Duration::from_secs(10 * 60))
        }
        "run_tool" => {
            let (tool, files) = (s("tool"), strings(a.get("files")));
            if !tool_ok(&tool) || files.is_empty() { return ("tool and files are needed".into(), false); }
            if !files.iter().all(|f| path_ok(f)) { return ("files must be full paths".into(), false); }
            let mut args = vec!["run".to_string(), tool];
            args.extend(files);
            if let Some(set) = a.get("settings").and_then(|v| v.as_object()) {
                for (k, v) in set {
                    let key = k.trim_start_matches('-').to_ascii_lowercase();
                    if !key.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') || key.is_empty() || RESERVED.contains(&key.as_str()) || key.starts_with("no-") { return (format!("{k} is not a setting a call can give (output, with and confirm are their own arguments)"), false); }
                    let v = match v { Value::String(x) => x.clone(), Value::Bool(b) => b.to_string(), other => other.to_string() };
                    if v.contains(['\n', '\r']) { return (format!("{k}: a value may not hold a line break"), false); }
                    /* --name=value: a setting is never mistaken for a file */
                    args.push(format!("--{}={}", k.trim_start_matches('-'), v));
                }
            }
            for w in strings(a.get("with")) { if !path_ok(&w) { return ("with must be full paths".into(), false); } args.push("--with".into()); args.push(w); }
            if !s("output").is_empty() {
                if !path_ok(&s("output")) { return ("output must be a full path".into(), false); }
                /* a call never writes over a file that is there: a new name, or a folder (where a taken name gets " (2)") */
                if std::path::Path::new(&s("output")).is_file() { return ("output is a file that is already there: give a new name, or a folder".into(), false); }
                args.push("-o".into()); args.push(s("output"));
            }
            if a.get("confirm").and_then(|v| v.as_bool()) == Some(true) { args.push("--yes".into()); }
            args.push("--timeout".into()); args.push("15m".into());
            pdfbrick(&args, Duration::from_secs(16 * 60))
        }
        _ => (format!("no tool called {name}"), false),
    }
}

/// A tool id as PDFBrick writes them (compress, pdf-to-markdown).
fn tool_ok(t: &str) -> bool { !t.is_empty() && t.len() < 64 && !t.starts_with('-') && t.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-') }
const NAMES: [&str; 5] = ["list_tools", "tool_settings", "read_text", "check_pdf", "run_tool"];

fn error(id: Value, code: i32, message: &str) -> Value { json!({ "jsonrpc": "2.0", "id": id, "error": { "code": code, "message": message } }) }

/// The answer to one message, or None for a notification or a response from the AI app (no method).
pub fn answer(msg: &Value) -> Option<Value> {
    let Some(obj) = msg.as_object() else { return Some(error(Value::Null, -32600, "not a request")) };
    let method = obj.get("method").and_then(|m| m.as_str());
    let id = obj.get("id").cloned();
    /* (a response to something this server asked, or a notification: nothing to say) */
    if method.is_none() && id.is_some() && (obj.contains_key("result") || obj.contains_key("error")) { return None; }
    let Some(id) = id else { return None };
    if !(id.is_string() || id.is_i64() || id.is_u64()) || obj.get("jsonrpc").and_then(|v| v.as_str()) != Some("2.0") { return Some(error(Value::Null, -32600, "not a valid request")); }
    let Some(method) = method else { return Some(error(id, -32600, "no method")) };
    let result = match method {
        "initialize" => {
            let asked = msg.pointer("/params/protocolVersion").and_then(|v| v.as_str()).unwrap_or(PROTOCOL);
            let v = if VERSIONS.contains(&asked) { asked } else { PROTOCOL };
            json!({ "protocolVersion": v, "capabilities": { "tools": {} },
                    "serverInfo": { "name": "pdfbrick", "title": "PDFBrick", "version": env!("CARGO_PKG_VERSION") },
                    "instructions": "PDFBrick works on PDF files on this PC, offline. Use full paths. Results are written as new files; read_text gives a PDF's text. Ask the person before run_tool with confirm: true." })
        }
        "ping" => json!({}),
        "tools/list" => json!({ "tools": tools() }),
        "tools/call" => {
            let name = msg.pointer("/params/name").and_then(|v| v.as_str()).unwrap_or("");
            if !NAMES.contains(&name) { return Some(error(id, -32602, &format!("PDFBrick has no tool called {name}"))); }
            let empty = Map::new();
            let args = msg.pointer("/params/arguments").and_then(|v| v.as_object()).unwrap_or(&empty);
            let Some(_slot) = Slot::take() else {
                return Some(json!({ "jsonrpc": "2.0", "id": id, "result": { "content": [{ "type": "text", "text": format!("PDFBrick is already running {MAX_RUNNING} tools. Try again when one has finished.") }], "isError": true } }));
            };
            let (text, ok) = call(name, args);
            json!({ "content": [{ "type": "text", "text": if text.is_empty() { if ok { "Done.".to_string() } else { "It did not work.".to_string() } } else { text } }], "isError": !ok })
        }
        _ => return Some(error(id, -32601, &format!("PDFBrick does not know {method}"))),
    };
    Some(json!({ "jsonrpc": "2.0", "id": id, "result": result }))
}

/// Reads messages until the AI app closes the connection. Each tool call runs on its own thread, so ping and other
/// calls are answered meanwhile; answers are written one whole line at a time.
/// Takes away what an earlier run left in the temporary folder (it ended before it could, a crash or a power cut).
fn sweep_left_behind() {
    let Ok(dir) = std::fs::read_dir(std::env::temp_dir()) else { return };
    let hour = Duration::from_secs(3600);
    for e in dir.flatten() {
        if !e.file_name().to_string_lossy().starts_with("pdfbrick-mcp-") { continue; }
        let old = e.metadata().and_then(|m| m.modified()).ok().and_then(|t| t.elapsed().ok()).is_some_and(|age| age > hour);
        if !old { continue; }
        let p = e.path();
        let _ = if p.is_dir() { std::fs::remove_dir_all(&p) } else { std::fs::remove_file(&p) };
    }
}

/// One line from the AI app, at most MAX_MESSAGE long (a longer one is read to its end and dropped: Some(None)).
/// None when the connection is closed.
fn next_line(input: &mut impl BufRead) -> Option<Option<String>> {
    let mut buf = Vec::new();
    let n = input.by_ref().take(MAX_MESSAGE as u64 + 1).read_until(b'\n', &mut buf).ok()?;
    if n == 0 { return None; }
    if buf.len() > MAX_MESSAGE && buf.last() != Some(&b'\n') {
        let mut rest = Vec::new();
        loop { rest.clear(); match input.by_ref().take(1 << 16).read_until(b'\n', &mut rest) { Ok(0) | Err(_) => return None, Ok(_) if rest.last() == Some(&b'\n') => break, Ok(_) => {} } }
        return Some(None);
    }
    Some(Some(String::from_utf8_lossy(&buf).into_owned()))
}

pub fn serve() -> ! {
    sweep_left_behind();
    let out = Arc::new(Mutex::new(std::io::stdout()));
    let say = |out: &Arc<Mutex<std::io::Stdout>>, r: Value| { let mut o = out.lock().unwrap(); let _ = writeln!(o, "{r}").and_then(|_| o.flush()); };
    let mut input = std::io::stdin().lock();
    while let Some(line) = next_line(&mut input) {
        let Some(line) = line else { say(&out, error(Value::Null, -32600, "message too large")); continue };
        if line.trim().is_empty() { continue; }
        match serde_json::from_str::<Value>(&line) {
            Err(e) => say(&out, error(Value::Null, -32700, &format!("not JSON: {e}"))),
            Ok(Value::Array(_)) => say(&out, error(Value::Null, -32600, "batches are not taken")),
            /* (when every place is taken the call is refused here, without a thread) */
            Ok(msg) if msg.get("method").and_then(|m| m.as_str()) == Some("tools/call") && BUSY.load(std::sync::atomic::Ordering::SeqCst) < MAX_RUNNING => {
                let out = out.clone();
                std::thread::spawn(move || { if let Some(r) = answer(&msg) { say(&out, r); } });
            }
            Ok(msg) => { if let Some(r) = answer(&msg) { say(&out, r); } }
        }
    }
    stop_all();
    std::process::exit(0)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn speaks_mcp() {
        let init = answer(&json!({ "jsonrpc": "2.0", "id": 1, "method": "initialize", "params": { "protocolVersion": "2025-06-18" } })).unwrap();
        assert_eq!(init["result"]["serverInfo"]["name"], "pdfbrick");
        assert!(answer(&json!({ "jsonrpc": "2.0", "method": "notifications/initialized" })).is_none());
        let list = answer(&json!({ "jsonrpc": "2.0", "id": 2, "method": "tools/list" })).unwrap();
        let names: Vec<&str> = list["result"]["tools"].as_array().unwrap().iter().map(|t| t["name"].as_str().unwrap()).collect();
        assert_eq!(names, ["list_tools", "tool_settings", "read_text", "check_pdf", "run_tool"]);
        let bad = answer(&json!({ "jsonrpc": "2.0", "id": 3, "method": "nope" })).unwrap();
        assert_eq!(bad["error"]["code"], -32601);
        let missing = answer(&json!({ "jsonrpc": "2.0", "id": 4, "method": "tools/call", "params": { "name": "read_text", "arguments": { "file": "/no/such.pdf" } } })).unwrap();
        assert_eq!(missing["result"]["isError"], true);
        assert_eq!(answer(&json!({ "jsonrpc": "2.0", "id": 5, "method": "tools/call", "params": { "name": "nope" } })).unwrap()["error"]["code"], -32602);
        assert!(answer(&json!({ "jsonrpc": "2.0", "id": 6, "result": {} })).is_none());
        assert_eq!(answer(&json!(5)).unwrap()["error"]["code"], -32600);
        assert_eq!(answer(&json!({ "jsonrpc": "2.0", "id": null, "method": "ping" })).unwrap()["error"]["code"], -32600);
        assert_eq!(answer(&json!({ "jsonrpc": "2.0", "id": 7, "method": "initialize", "params": { "protocolVersion": "1999-01-01" } })).unwrap()["result"]["protocolVersion"], PROTOCOL);
    }
    #[test]
    fn at_most_two_tools_at_once() {
        /* (other tests may hold a place for a moment, so this counts what it got rather than expecting two) */
        let mut got = Vec::new();
        while let Some(s) = Slot::take() { got.push(s); assert!(got.len() <= MAX_RUNNING); }
        assert!(Slot::take().is_none());
        drop(got);
        assert!(Slot::take().is_some());
    }
    #[test]
    fn a_huge_message_is_dropped_and_the_next_is_read() {
        let mut data = vec![b'x'; MAX_MESSAGE + 10];
        data.extend_from_slice(b"\n{\"a\":1}\n");
        let mut r = std::io::Cursor::new(data);
        assert_eq!(next_line(&mut r), Some(None));
        assert_eq!(next_line(&mut r), Some(Some("{\"a\":1}\n".into())));
        assert_eq!(next_line(&mut r), None);
    }
    #[test]
    fn refuses_what_the_command_line_would_misread() {
        let run = |a: Value| call("run_tool", a.as_object().unwrap());
        assert!(!run(json!({ "tool": "remove-pages", "files": ["/tmp/a.pdf", "--yes"] })).1);
        assert!(!run(json!({ "tool": "remove-pages", "files": ["relative.pdf"] })).1);
        assert!(!run(json!({ "tool": "remove-pages", "files": ["/tmp/a.pdf"], "settings": { "out": "/tmp/v.pdf" } })).1);
        assert!(!run(json!({ "tool": "remove-pages", "files": ["/tmp/a.pdf"], "settings": { "YES": true } })).1);
        assert!(!run(json!({ "tool": "remove-pages", "files": ["/tmp/a.pdf"], "settings": { "pages": "2\n--yes" } })).1);
        assert!(!run(json!({ "tool": "--help", "files": ["/tmp/a.pdf"] })).1);
        let have = std::env::temp_dir().join(format!("pdfbrick-mcp-test-{}.pdf", std::process::id()));
        std::fs::write(&have, b"%PDF-1.4").unwrap();
        let there = have.to_string_lossy().into_owned();
        assert!(run(json!({ "tool": "compress", "files": [there.clone()], "output": there.clone() })).0.contains("already there"));
        let _ = std::fs::remove_file(&have);
        assert!(!call("check_pdf", json!({ "files": ["/tmp/a.pdf"], "contains": ["--signed"] }).as_object().unwrap()).1);
    }
}
