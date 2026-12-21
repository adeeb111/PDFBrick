// What agents may do in PDFBrick (Settings ▸ Agentic AI): Off, Look or Act, and the folders they may use. Agents, on
// this PC and remote ones, come through AppDoor (appdoor_door.rs, `pdfbrick mcp`), the one door; PDFBrick's commands
// run in the page as the Terminal's own (src/terminal/agent.ts), and the files they read and write go through
// door_list, door_read and door_write here, which work only inside the folders chosen for agents.
//
// Off, Look or Act is kept in a file beside the AI switch, read on every call.
use serde_json::{json, Value};
use std::path::PathBuf;
use tauri::AppHandle;


fn dir() -> Option<PathBuf> { crate::aiswitch::file().and_then(|f| f.parent().map(PathBuf::from)) }
fn kept(name: &str) -> Option<String> { std::fs::read_to_string(dir()?.join(name)).ok().map(|s| s.trim().to_string()) }
fn keep(name: &str, text: &str) -> Result<(), String> {
    let d = dir().ok_or("no settings folder")?;
    std::fs::create_dir_all(&d).map_err(|e| e.to_string())?;
    crate::files::write_atomic(&d.join(name), text.as_bytes())
}

/// "off", "look" or "act". Off when it was never set, and while the AI switch is off (it stops every kind of AI).
pub fn mode() -> String {
    if crate::aiswitch::mode() == "off" { return "off".into(); }
    match kept("agentic").as_deref() { Some(m @ ("look" | "act")) => m.into(), _ => "off".into() }
}

/// The folders PDFBrick's tools may use for an agent: those chosen in Settings that are still there, else Documents.
pub fn folders() -> Vec<PathBuf> {
    let chosen: Vec<PathBuf> = kept("agentic-folders").unwrap_or_default().lines().filter(|l| !l.trim().is_empty()).filter_map(|l| std::fs::canonicalize(l.trim()).ok()).filter(|p| p.is_dir()).collect();
    if !chosen.is_empty() { return chosen; }
    dirs::document_dir().and_then(|d| std::fs::canonicalize(d).ok()).into_iter().collect()
}

/// The folders the person chose for agents (not the Documents default), as they are now.
fn chosen() -> Vec<PathBuf> { kept("agentic-folders").unwrap_or_default().lines().filter(|l| !l.trim().is_empty()).filter_map(|l| std::fs::canonicalize(l.trim()).ok()).filter(|p| p.is_dir()).map(|p| PathBuf::from(crate::files::usual(&p))).collect() }
/// At start, with agents on: the folders chosen for them are read by Ask too (chosen before that was so).
pub fn include_chosen(app: &AppHandle) { if mode() != "off" { let _ = crate::index::include(app, &chosen()); } }
/// The AI switch was on "AI apps (MCP)" before Agentic AI: it becomes Ask, and agents may look, as they could.
pub fn carry_over() {
    if crate::aiswitch::mode() == "mcp" && crate::aiswitch::ai_switch_set("ask".into()).is_ok() && kept("agentic").is_none() { let _ = keep("agentic", "look"); }
}

#[tauri::command]
pub fn door_get() -> Value {
    let exe = crate::store::exe_for_others();
    json!({ "mode": mode(), "folders": folders().iter().map(|f| crate::files::usual(f)).collect::<Vec<_>>(), "exe": exe })
}
#[tauri::command]
pub fn door_set(mode: String) -> Result<(), String> {
    if !matches!(mode.as_str(), "off" | "look" | "act") { return Err("not a door position".into()); }
    keep("agentic", &mode)
}
/// Adds a folder agents may use, picked by the person in the system's folder picker (never a path the page names).
#[tauri::command]
pub async fn door_folder_add(app: AppHandle) -> Result<Vec<String>, String> {
    use tauri_plugin_dialog::DialogExt;
    let a = app.clone();
    let picked = tauri::async_runtime::spawn_blocking(move || a.dialog().file().blocking_pick_folder()).await.map_err(|e| e.to_string())?;
    let Some(picked) = picked else { return Ok(folders_now()) };
    let p = std::fs::canonicalize(picked.into_path().map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    let mut list: Vec<String> = kept("agentic-folders").unwrap_or_default().lines().map(|l| l.trim().to_string()).filter(|l| !l.is_empty()).collect();
    let s = crate::files::usual(&p);
    if !list.contains(&s) { list.push(s.clone()); }
    keep("agentic-folders", &list.join("\n"))?;
    crate::index::include(&app, &[PathBuf::from(&s)])?;
    Ok(folders_now())
}
/// Takes a folder off the list. With none left, agents are kept to Documents.
#[tauri::command]
pub fn door_folder_remove(folder: String) -> Result<Vec<String>, String> {
    let list: Vec<String> = kept("agentic-folders").unwrap_or_default().lines().map(|l| l.trim().to_string()).filter(|l| !l.is_empty() && *l != folder).collect();
    keep("agentic-folders", &list.join("\n"))?;
    Ok(folders_now())
}
fn folders_now() -> Vec<String> { folders().iter().map(|f| crate::files::usual(f)).collect() }

/// A folder chosen for agents, given as it was listed (door_get), resolved; else why not.
fn agents_folder(path: &str) -> Result<PathBuf, String> {
    let real = std::fs::canonicalize(path).map_err(|_| format!("{path} is not there"))?;
    if folders().iter().any(|f| *f == real) { Ok(real) } else { Err(format!("{path} is not a folder PDFBrick may use for agents")) }
}
/// The plain files directly in a folder chosen for agents, for their Terminal's /mnt (links left out).
#[tauri::command]
pub async fn door_list(path: String) -> Result<Vec<crate::watch::Entry>, String> {
    if mode() == "off" { return Err("PDFBrick is closed to AI agents.".into()); }
    crate::files::off_thread(move || Ok(crate::watch::entries(&agents_folder(&path)?, false)?.into_iter().filter(|e| crate::watch::plain(&e.name).is_ok() && !e.name.ends_with(".pdfbrick-saving") && !e.name.ends_with(".part")).collect())).await
}
/// A file's bytes for an agent's read: only while the door is open, only inside the folders chosen for agents,
/// checked on the file as opened (a link swapped in leads nowhere), at most 512 MB.
#[tauri::command]
pub fn door_read(path: String) -> Result<tauri::ipc::Response, String> {
    if mode() == "off" { return Err("PDFBrick is closed to AI agents.".into()); }
    let p = std::path::PathBuf::from(&path);
    if !p.is_absolute() { return Err(format!("{path} is not a full path")); }
    let allowed = folders();
    crate::files::read_at_most_within(&p, 512 * 1024 * 1024, &allowed).map_err(|e| format!("{path}: {e}"))?.map(tauri::ipc::Response::new).ok_or_else(|| format!("{path} is larger than 512 MB"))
}
/// A new file an agent's run made, written after the person's yes in the page: only in Act, only directly in a folder
/// chosen for agents, whole or not at all, never over a file (a name that is taken gets " (2)"). The name used.
#[tauri::command]
pub async fn door_write(request: tauri::ipc::Request<'_>) -> Result<String, String> {
    if mode() != "act" { return Err("PDFBrick is not open to AI agents for writing (Settings, Agentic AI: Act).".into()); }
    let h = |k: &str| -> Result<String, String> { crate::files::percent_decode(request.headers().get(k).and_then(|v| v.to_str().ok()).ok_or("Missing folder or name.")?) };
    let (dir, name) = (h("x-folder")?, h("x-name")?);
    let want = crate::files::safe_name(crate::watch::plain(&name)?);
    crate::watch::plain(&want)?;
    let bytes = crate::files::body_bytes(&request)?;
    crate::bricks::fits(bytes.len())?;
    crate::files::off_thread(move || {
        let at = crate::cli::write_new(&agents_folder(&dir)?.join(&want), &bytes)?;
        Ok(at.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or(want))
    }).await
}
