// Other apps Ask may use (Ask's Connect mode, MindBot's mindbot/apps): each its own MCP server, a program on this PC
// the person chose here in the system's file picker (never one the page names), started with its input and output
// redirected while Ask is open. Lines pass both ways, and each line to the app is checked first (Gate): only starting,
// listing tools and calling them pass; a tool passes freely only if the app's own list marked it read-only; any other
// passes only when the app may act and the person said yes in PDFBrick's own dialog in the last minute, used once. So
// a page that went wrong still can't make another app change anything. The apps end when Ask closes, and with PDFBrick.

use serde_json::{json, Value};
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Write};
use std::path::PathBuf;
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};

const MOST_TOOLS: usize = 400;
const MAX_APPS: usize = 12;
const YES_FOR: Duration = Duration::from_secs(60);
const PASSES: [&str; 6] = ["initialize", "notifications/initialized", "notifications/cancelled", "ping", "tools/list", "tools/call"];

/// What may pass to one app, line by line (JSON-RPC, one message a line).
pub struct Gate { access: String, reads: HashMap<String, bool>, listing: Vec<String>, yes_until: Option<Instant> }
impl Gate {
    pub fn new(access: &str) -> Self { Gate { access: access.into(), reads: HashMap::new(), listing: Vec::new(), yes_until: None } }
    /// The person said yes in PDFBrick's dialog: one change may pass in the next minute.
    pub fn yes(&mut self) { self.yes_until = Some(Instant::now() + YES_FOR); }
    /// A line from the page to the app: None when it may pass, else the error line to give the page in its place
    /// (empty for a notification, which has no answer).
    pub fn to_app(&mut self, line: &str) -> Option<String> {
        let Ok(Value::Object(m)) = serde_json::from_str::<Value>(line) else { return Some(refuse(None, "not one message")) };
        let id = m.get("id").cloned();
        let Some(method) = m.get("method").and_then(|v| v.as_str()) else { return Some(refuse(id, "only requests go to the app")) };
        if !PASSES.contains(&method) { return Some(refuse(id, &format!("PDFBrick doesn't pass '{method}' to other apps"))); }
        if self.access == "off" { return Some(refuse(id, "that app is turned off")); }
        if method == "tools/list" { if let Some(i) = &id { self.listing.push(i.to_string()); } }
        if method != "tools/call" { return None; }
        let Some(tool) = m.get("params").and_then(|p| p.get("name")).and_then(|v| v.as_str()).filter(|t| !t.is_empty()) else { return Some(refuse(id, "a tool call needs the tool's name")) };
        if self.reads.get(tool) == Some(&true) { return None; }
        /* a change, or a tool the app didn't say only reads */
        if self.access != "act" { return Some(refuse(id, "that changes something, and this app may only look")); }
        match self.yes_until { Some(u) if Instant::now() <= u => { self.yes_until = None; None } _ => Some(refuse(id, "that changes something, so it needs your yes in PDFBrick first")) }
    }
    /// A line from the app to the page: its tool list says which tools only read.
    pub fn from_app(&mut self, line: &str) {
        if self.listing.is_empty() { return; }
        let Ok(Value::Object(m)) = serde_json::from_str::<Value>(line) else { return };
        let Some(id) = m.get("id").map(|v| v.to_string()) else { return };
        let Some(at) = self.listing.iter().position(|x| *x == id) else { return };
        self.listing.remove(at);
        if let Some(tools) = m.get("result").and_then(|r| r.get("tools")).and_then(|t| t.as_array()) {
            for t in tools.iter().take(MOST_TOOLS) {
                if let Some(n) = t.get("name").and_then(|v| v.as_str()).filter(|n| !n.is_empty()) {
                    self.reads.insert(n.into(), t.get("annotations").and_then(|a| a.get("readOnlyHint")).and_then(|v| v.as_bool()) == Some(true));
                }
            }
        }
    }
}
fn refuse(id: Option<Value>, why: &str) -> String {
    match id { None => String::new(), Some(id) => json!({ "jsonrpc": "2.0", "id": id, "error": { "code": -32001, "message": why } }).to_string() }
}

/// An app the person added: its program and arguments are kept here, never shown to or taken from the page.
#[derive(serde::Serialize, serde::Deserialize, Clone)]
struct App { id: String, name: String, program: String, args: Vec<String>, access: String }
fn file() -> Option<PathBuf> { crate::aiswitch::file().and_then(|f| f.parent().map(|d| d.join("ask-apps.json"))) }
fn load() -> Vec<App> { file().and_then(|f| std::fs::read_to_string(f).ok()).and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default() }
fn save(list: &[App]) -> Result<(), String> {
    let f = file().ok_or("no settings folder")?;
    if let Some(d) = f.parent() { std::fs::create_dir_all(d).map_err(|e| e.to_string())?; }
    crate::files::write_atomic(&f, serde_json::to_string_pretty(list).map_err(|e| e.to_string())?.as_bytes())
}
fn shown(list: &[App]) -> Value { json!(list.iter().map(|a| json!({ "id": a.id, "name": a.name, "access": a.access })).collect::<Vec<_>>()) }

struct Running { child: Child, input: ChildStdin, gate: Gate }
static RUNNING: Mutex<Option<HashMap<String, Running>>> = Mutex::new(None);
fn running<T>(f: impl FnOnce(&mut HashMap<String, Running>) -> T) -> T { let mut g = RUNNING.lock().unwrap_or_else(|e| e.into_inner()); f(g.get_or_insert_with(HashMap::new)) }

#[tauri::command]
pub fn apps_list() -> Value { shown(&load()) }
/// Adds an app: its program picked by the person in the system's file picker, a name and its arguments typed in
/// PDFBrick's Settings, and whether it may only look or also act.
#[tauri::command]
pub async fn apps_add(app: AppHandle, name: String, args: String, access: String) -> Result<Value, String> {
    use tauri_plugin_dialog::DialogExt;
    let mut list = load();
    if list.len() >= MAX_APPS { return Err(format!("At most {MAX_APPS} apps.")); }
    let picked = tauri::async_runtime::spawn_blocking(move || app.dialog().file().add_filter("Program", &["exe", "cmd", "bat"]).blocking_pick_file()).await.map_err(|e| e.to_string())?;
    let Some(p) = picked else { return Ok(shown(&list)) };
    let program = p.into_path().map_err(|e| e.to_string())?.to_string_lossy().into_owned();
    let name = name.trim().chars().take(60).collect::<String>();
    let name = if name.is_empty() { std::path::Path::new(&program).file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_else(|| "App".into()) } else { name };
    let args = args.split_whitespace().take(20).map(String::from).collect();
    list.push(App { id: crate::runs::new_name().chars().filter(|c| c.is_ascii_alphanumeric()).take(10).collect(), name, program, args, access: if access == "act" { "act".into() } else { "look".into() } });
    save(&list)?;
    Ok(shown(&list))
}
#[tauri::command]
pub fn apps_set(id: String, access: String) -> Result<Value, String> {
    let mut list = load();
    if access == "remove" { list.retain(|a| a.id != id); app_close(id.clone()); } else if let Some(a) = list.iter_mut().find(|a| a.id == id) { a.access = if access == "act" { "act".into() } else { "look".into() }; }
    save(&list)?;
    Ok(shown(&list))
}
/// Starts an app; its lines come to the page as "ask-app-line" events, its end as "ask-app-close".
#[tauri::command]
pub fn app_open(app: AppHandle, id: String) -> Result<(), String> {
    let a = load().into_iter().find(|a| a.id == id).ok_or("No such app.")?;
    app_close(id.clone());
    let mut cmd = Command::new(&a.program);
    cmd.args(&a.args).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null());
    #[cfg(windows)] { use std::os::windows::process::CommandExt; cmd.creation_flags(0x0800_0000); }
    let mut child = cmd.spawn().map_err(|e| format!("{} did not start: {e}", a.name))?;
    let (input, out) = (child.stdin.take().ok_or("no input")?, child.stdout.take().ok_or("no output")?);
    running(|r| r.insert(id.clone(), Running { child, input, gate: Gate::new(&a.access) }));
    std::thread::spawn(move || {
        for line in BufReader::new(out).lines() {
            let Ok(line) = line else { break };
            if line.len() > 4 << 20 { continue; }
            running(|r| if let Some(x) = r.get_mut(&id) { x.gate.from_app(&line) });
            let _ = app.emit("ask-app-line", json!({ "id": id, "line": line }));
        }
        running(|r| { if let Some(mut x) = r.remove(&id) { let _ = x.child.kill(); } });
        let _ = app.emit("ask-app-close", json!({ "id": id }));
    });
    Ok(())
}
/// A line from the page to an app, checked first: a refused one is answered here, with the reason.
#[tauri::command]
pub fn app_send(app: AppHandle, id: String, line: String) -> Result<(), String> {
    let refused = running(|r| -> Result<Option<String>, String> {
        let x = r.get_mut(&id).ok_or("That app is not running.")?;
        if let Some(no) = x.gate.to_app(&line) { return Ok(Some(no)); }
        x.input.write_all(format!("{}\n", line.trim_end()).as_bytes()).and_then(|_| x.input.flush()).map_err(|e| e.to_string())?;
        Ok(None)
    })?;
    if let Some(no) = refused { if !no.is_empty() { let _ = app.emit("ask-app-line", json!({ "id": id, "line": no })); } }
    Ok(())
}
/// The person's yes for one change in an app, asked in PDFBrick's own dialog (not the page's).
#[tauri::command]
pub async fn app_yes(app: AppHandle, id: String, label: String) -> Result<bool, String> {
    use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};
    let name = load().into_iter().find(|a| a.id == id).map(|a| a.name).ok_or("No such app.")?;
    let label: String = label.chars().filter(|c| !c.is_control()).take(200).collect();
    let yes = tauri::async_runtime::spawn_blocking(move || app.dialog().message(format!("Ask wants {name} to: {label}\n\nThis changes something in {name}. Allow it once?")).title("PDFBrick").kind(MessageDialogKind::Warning).buttons(MessageDialogButtons::OkCancelCustom("Allow".into(), "Not now".into())).blocking_show()).await.map_err(|e| e.to_string())?;
    if yes { running(|r| if let Some(x) = r.get_mut(&id) { x.gate.yes() }); }
    Ok(yes)
}
#[tauri::command]
pub fn app_close(id: String) { running(|r| if let Some(mut x) = r.remove(&id) { let _ = x.child.kill(); }); }
/// Every app ends (Ask closed, or PDFBrick ending).
#[tauri::command]
pub fn apps_close_all() { running(|r| for (_, mut x) in r.drain() { let _ = x.child.kill(); }); }

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn a_change_needs_act_and_a_fresh_yes_used_once() {
        let mut g = Gate::new("act");
        assert!(g.to_app(r#"{"jsonrpc":"2.0","id":1,"method":"tools/list"}"#).is_none());
        g.from_app(r#"{"jsonrpc":"2.0","id":1,"result":{"tools":[{"name":"look","annotations":{"readOnlyHint":true}},{"name":"wipe"}]}}"#);
        assert!(g.to_app(r#"{"id":2,"method":"tools/call","params":{"name":"look"}}"#).is_none());
        assert!(g.to_app(r#"{"id":3,"method":"tools/call","params":{"name":"wipe"}}"#).unwrap().contains("needs your yes"));
        g.yes();
        assert!(g.to_app(r#"{"id":4,"method":"tools/call","params":{"name":"wipe"}}"#).is_none());
        assert!(g.to_app(r#"{"id":5,"method":"tools/call","params":{"name":"wipe"}}"#).is_some());
    }
    #[test]
    fn look_only_and_other_methods_are_refused() {
        let mut g = Gate::new("look");
        g.yes();
        assert!(g.to_app(r#"{"id":1,"method":"tools/call","params":{"name":"unknown"}}"#).unwrap().contains("may only look"));
        assert!(g.to_app(r#"{"id":2,"method":"resources/read"}"#).unwrap().contains("doesn't pass"));
        assert_eq!(g.to_app(r#"{"method":"sampling/createMessage"}"#).unwrap(), "");
        assert!(g.to_app("not json").is_some());
    }
}
