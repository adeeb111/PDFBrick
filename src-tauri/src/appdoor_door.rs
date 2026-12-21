// AppDoor's door for PDFBrick (vendor/appdoor-native), for remote agents: its pipe, its switch (off until the person
// turns it on), approvals, limits and the record of what they did. What they may do is the Terminal's catalog as
// abilities, never the shell (ai/appdoor.ts); each call is run by MindBot's door in the page as the Terminal line it
// is. `pdfbrick --mcp --remote` (main.rs) passes a remote controller's messages here; agents on this PC keep
// `pdfbrick mcp`, the relay to MindBot's door (door.rs).
use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::{mpsc, Mutex, OnceLock};
use std::time::Duration;
use tauri::{AppHandle, Emitter};

static DOOR: OnceLock<appdoor::Door> = OnceLock::new();
static APP: OnceLock<AppHandle> = OnceLock::new();
/// The calls waiting for the page's answer, by their number.
static WAITING: Mutex<Option<HashMap<u64, mpsc::Sender<Result<Value, String>>>>> = Mutex::new(None);
static NEXT: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(1);

fn settings_file() -> Option<std::path::PathBuf> { crate::aiswitch::file().and_then(|f| f.parent().map(|d| d.join("appdoor.json"))) }

/// One call from an agent, run in the page (ai/appdoor.ts answers with appdoor_answer). At most 16 minutes, as the old door.
fn work(c: appdoor::Call) -> Result<Value, String> {
    let app = APP.get().ok_or("PDFBrick's window is not ready")?;
    let n = NEXT.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
    let (tx, rx) = mpsc::channel();
    WAITING.lock().map_err(|e| e.to_string())?.get_or_insert_with(HashMap::new).insert(n, tx);
    let gone = || { if let Ok(mut w) = WAITING.lock() { if let Some(m) = w.as_mut() { m.remove(&n); } } };
    if let Err(e) = app.emit_to("main", "appdoor:call", json!({ "n": n, "tool": c.tool, "args": c.args, "preview": c.preview, "checking": c.checking })) { gone(); return Err(e.to_string()); }
    let end = std::time::Instant::now() + Duration::from_secs(16 * 60);
    loop {
        match rx.recv_timeout(Duration::from_millis(100)) {
            Ok(r) => return r,
            Err(mpsc::RecvTimeoutError::Timeout) if c.cancelled.load(std::sync::atomic::Ordering::SeqCst) || std::time::Instant::now() >= end => { gone(); return Err("stopped".into()); }
            Err(mpsc::RecvTimeoutError::Timeout) => {}
            Err(_) => { gone(); return Err("the page did not answer".into()); }
        }
    }
}

/// Opens the door with the abilities the page made from the Terminal's catalog. Once a run of the app: a second call
/// changes nothing.
#[tauri::command]
pub fn appdoor_open(app: AppHandle, manifest: String) -> Result<Value, String> {
    if let Some(d) = DOOR.get() { return Ok(d.settings()); }
    let _ = APP.set(app);
    /* (asked only away from Windows: there the core shows its own card, and Windows Hello after it for a change) */
    let d = appdoor::Door::open(&manifest, settings_file(), work, |_| appdoor::Said::CantAsk)?;
    let s = d.settings();
    let _ = DOOR.set(d);
    Ok(s)
}

/// The page's answer to one call.
#[tauri::command]
pub fn appdoor_answer(n: u64, ok: bool, result: Value) {
    let tx = WAITING.lock().ok().and_then(|mut w| w.as_mut().and_then(|m| m.remove(&n)));
    if let Some(tx) = tx { let _ = tx.send(if ok { Ok(result) } else { Err(result.as_str().map(String::from).unwrap_or_else(|| result.to_string())) }); }
}

/// The door's settings, for Settings, Agentic AI (remote agents among them). Only the app's own screen changes them.
#[tauri::command]
pub fn appdoor_settings() -> Result<Value, String> { DOOR.get().map(|d| d.settings()).ok_or_else(|| "the door is not open".into()) }

#[tauri::command]
pub fn appdoor_set(change: Value) -> Result<Value, String> {
    let d = DOOR.get().ok_or("the door is not open")?;
    d.set(&change)?;
    Ok(d.settings())
}

/// What agents did, newest last (who asked what, with secrets and paths left out).
#[tauri::command]
pub fn appdoor_history() -> Result<Value, String> { DOOR.get().map(|d| d.history()).ok_or_else(|| "the door is not open".into()) }
