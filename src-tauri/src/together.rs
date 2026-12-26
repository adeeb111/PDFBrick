// Workspaces: folders the person picked where every version of their documents is kept, on this PC or in a folder that a
// cloud program or a server shares. Files are only ever added, never written over or removed, so two PCs that add at the
// same time never undo each other. A version's record (which version it came from) is a small file in RECORDS. The page
// never names a folder that was not picked here, and only plain file names are read or written inside one.

use crate::watch::{file_in, plain};
use std::path::{Path, PathBuf};
use tauri::ipc::{Request, Response};
use tauri::{AppHandle, Manager};

const MAX_BYTES: u64 = 512 << 20;
/// A record is a few lines; a larger file there is not one.
const MAX_RECORD: u64 = 64 << 10;
const MOST_RECORDS: usize = 20_000;
const RECORDS: &str = "PDFBrick versions";
static LIST: std::sync::Mutex<()> = std::sync::Mutex::new(());

fn store(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join("workspaces.json"))
}
fn change(app: &AppHandle, with: impl FnOnce(&mut Vec<PathBuf>)) -> Result<(), String> {
    let _one = LIST.lock().unwrap_or_else(|e| e.into_inner());
    let file = store(app)?;
    let mut list = crate::files::saved_folders(&file)?;
    with(&mut list);
    let json = serde_json::to_string(&list.iter().map(|p| p.to_string_lossy().to_string()).collect::<Vec<_>>()).map_err(|e| e.to_string())?;
    crate::files::write_atomic(&file, json.as_bytes())
}
fn folder(app: &AppHandle, path: &str) -> Result<PathBuf, String> {
    let real = Path::new(path).canonicalize().map_err(|_| "That folder is no longer there.".to_string())?;
    if crate::files::saved_folders(&store(app)?)?.iter().filter_map(|r| r.canonicalize().ok()).any(|r| r == real) { Ok(real) } else { Err("That folder is not one of your workspaces.".into()) }
}
/// The folder of records in a workspace: a real folder there, never a link out of it.
fn records(dir: &Path, make: bool) -> Result<Option<PathBuf>, String> {
    let p = dir.join(RECORDS);
    if make { match std::fs::create_dir(&p) { Err(e) if e.kind() != std::io::ErrorKind::AlreadyExists => return Err(e.to_string()), _ => {} } }
    match std::fs::symlink_metadata(&p) {
        Ok(m) if m.is_dir() && !crate::runs::is_link(&m) => p.canonicalize().map(Some).map_err(|e| e.to_string()),
        Ok(_) => Err("The folder of versions in this workspace is not a plain folder, so it is not used.".into()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

#[tauri::command]
pub async fn together_folders(app: AppHandle) -> Result<Vec<String>, String> {
    crate::files::off_thread(move || Ok(crate::files::saved_folders(&store(&app)?)?.iter().map(|p| p.to_string_lossy().to_string()).collect())).await
}

/// Opens the folder picker and remembers the folder. Returns its path, or None when cancelled.
#[tauri::command]
pub async fn together_pick(app: AppHandle) -> Result<Option<String>, String> {
    let Some(picked) = crate::files::file_dialog(&app).blocking_pick_folder() else { return Ok(None) };
    let path = picked.into_path().map_err(|e| e.to_string())?.canonicalize().map_err(|e| e.to_string())?;
    change(&app, |list| if !list.contains(&path) { list.push(path.clone()); })?;
    Ok(Some(path.to_string_lossy().to_string()))
}

/// Takes a workspace off the list; the folder and everything in it stay.
#[tauri::command]
pub async fn together_forget(app: AppHandle, path: String) -> Result<(), String> {
    crate::files::off_thread(move || change(&app, |list| list.retain(|p| p.to_string_lossy() != path))).await
}

#[derive(serde::Serialize)]
pub struct Record { name: String, text: String }
/// Every version's record. One that cannot be read now (a cloud program is still fetching it) is left out.
fn read_records(dir: &Path) -> Result<Vec<Record>, String> {
    let Some(at) = records(dir, false)? else { return Ok(vec![]) };
    let mut out = vec![];
    for e in crate::watch::entries(&at, false)?.into_iter().filter(|e| e.name.ends_with(".json")).take(MOST_RECORDS) {
        let Ok(p) = file_in(&at, &e.name) else { continue };
        if let Ok(Some(b)) = crate::files::read_at_most(&p, MAX_RECORD) { if let Ok(text) = String::from_utf8(b) { out.push(Record { name: e.name, text }); } }
    }
    Ok(out)
}
#[tauri::command]
pub async fn together_records(app: AppHandle, path: String) -> Result<Vec<Record>, String> {
    crate::files::off_thread(move || read_records(&folder(&app, &path)?)).await
}

#[tauri::command]
pub async fn together_read(app: AppHandle, path: String, name: String) -> Result<Response, String> {
    crate::files::off_thread(move || {
        let file = file_in(&folder(&app, &path)?, &name)?;
        crate::files::read_at_most(&file, MAX_BYTES).map_err(|e| e.to_string())?.map(Response::new).ok_or_else(|| "The file is larger than 512 MB.".into())
    }).await
}

/// Adds a file (or, with x-record, a version's record) under a name of its own. Returns the name used.
#[tauri::command]
pub async fn together_write(app: AppHandle, request: Request<'_>) -> Result<String, String> {
    let h = |k: &str| -> Result<String, String> { crate::files::percent_decode(request.headers().get(k).and_then(|v| v.to_str().ok()).ok_or("Missing folder or name.")?) };
    let (dir, name, record) = (h("x-folder")?, h("x-name")?, request.headers().contains_key("x-record"));
    let want = crate::files::safe_name(plain(&name)?);
    plain(&want)?;
    let bytes = crate::files::body_bytes(&request)?;
    if record && bytes.len() as u64 > MAX_RECORD { return Err("That record is too long.".into()); }
    crate::bricks::fits(bytes.len())?;
    crate::files::off_thread(move || {
        let dir = folder(&app, &dir)?;
        let at = if record { records(&dir, true)?.ok_or("The folder of versions could not be made.")? } else { dir };
        let at = crate::cli::write_new(&at.join(&want), &bytes)?;
        Ok(at.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or(want))
    }).await
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn records_are_read_and_nothing_else() {
        let dir = std::env::temp_dir().join(format!("pdfbrick-together-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let dir = dir.canonicalize().unwrap();
        assert!(read_records(&dir).unwrap().is_empty(), "a new folder has no versions");
        let at = records(&dir, true).unwrap().unwrap();
        std::fs::write(at.join("a.json"), b"{}").unwrap();
        std::fs::write(at.join("b.txt"), b"no").unwrap();
        std::fs::write(at.join("big.json"), vec![b' '; MAX_RECORD as usize + 1]).unwrap();
        std::fs::write(at.join("bad.json"), [0xff, 0xfe, 0x00]).unwrap();
        assert_eq!(read_records(&dir).unwrap().iter().map(|r| r.name.as_str()).collect::<Vec<_>>(), vec!["a.json"]);
        std::fs::remove_dir_all(&at).unwrap();
        #[cfg(unix)]
        {
            std::os::unix::fs::symlink(std::env::temp_dir(), dir.join(RECORDS)).unwrap();
            assert!(read_records(&dir).is_err(), "a link out of the workspace is not followed");
        }
        let _ = std::fs::remove_dir_all(&dir);
    }
}
