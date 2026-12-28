// Watched folders for Workflow Studio: an "in" folder whose new files are run through a workflow, and an "out"
// folder the results are written to. Both are picked in a folder dialog this code opens and are remembered, so the
// page never names a folder itself. Only plain file names (no folders, no "..") are read or written inside them.

use crate::runs::is_link;
use std::path::{Path, PathBuf};
use tauri::ipc::{Request, Response};
use tauri::{AppHandle, Manager};

const MAX_BYTES: u64 = 512 * 1024 * 1024;

fn store(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join("watch-folders.json"))
}

/// The list is read, changed and written by one at a time (two folder windows answered at once keep both folders).
static LIST: std::sync::Mutex<()> = std::sync::Mutex::new(());
fn change(app: &AppHandle, with: impl FnOnce(&mut Vec<PathBuf>)) -> Result<(), String> {
    let _one = LIST.lock().unwrap_or_else(|e| e.into_inner());
    let file = store(app)?;
    let mut list = crate::files::saved_folders(&file)?;
    with(&mut list);
    let json = serde_json::to_string(&list.iter().map(|p| p.to_string_lossy().to_string()).collect::<Vec<_>>()).map_err(|e| e.to_string())?;
    crate::files::write_atomic(&file, json.as_bytes())
}

fn roots(app: &AppHandle) -> Vec<PathBuf> {
    store(app).ok().and_then(|p| std::fs::read_to_string(p).ok()).and_then(|s| serde_json::from_str::<Vec<String>>(&s).ok()).unwrap_or_default().into_iter().map(PathBuf::from).collect()
}

/// The folders picked for watching (the automation engine may work inside them: bricks.rs).
pub(crate) fn picked(app: &AppHandle) -> Vec<PathBuf> { roots(app) }

/// The folder, if it is one the person picked for watching (after resolving links and "..").
fn folder(app: &AppHandle, path: &str) -> Result<PathBuf, String> {
    let real = Path::new(path).canonicalize().map_err(|_| "That folder is no longer there.".to_string())?;
    if roots(app).iter().filter_map(|r| r.canonicalize().ok()).any(|r| r == real) { Ok(real) } else { Err("That folder was not picked for a workflow.".into()) }
}

/// A file directly in `dir`, that is not a link and resolves to where it says it is.
pub(crate) fn file_in(dir: &Path, name: &str) -> Result<PathBuf, String> {
    let p = dir.join(plain(name)?);
    let m = std::fs::symlink_metadata(&p).map_err(|_| "The file is no longer there.".to_string())?;
    if is_link(&m) || !m.is_file() { return Err("That is a link or not a file, so it is not used.".into()); }
    let real = p.canonicalize().map_err(|e| e.to_string())?;
    if real.parent() != Some(dir) { return Err("The file leads outside the watched folder.".into()); }
    Ok(real)
}

/// Whether another program still has the file open (Windows: opening it with no sharing fails while it is in use).
#[cfg(windows)]
fn busy(p: &Path) -> bool {
    use std::os::windows::fs::OpenOptionsExt;
    std::fs::OpenOptions::new().read(true).share_mode(0).open(p).is_err()
}
/// Linux: a read lease is refused while any program has the file open to write (a drive with no leases says nothing).
#[cfg(target_os = "linux")]
fn busy(p: &Path) -> bool {
    use std::os::fd::AsRawFd;
    let Ok(f) = std::fs::File::open(p) else { return true };
    /* (the lease goes when the file is closed here) */
    let refused = unsafe { libc::fcntl(f.as_raw_fd(), libc::F_SETLEASE, libc::F_RDLCK) } == -1;
    refused && std::io::Error::last_os_error().raw_os_error() == Some(libc::EAGAIN)
}
#[cfg(not(any(windows, target_os = "linux")))]
fn busy(_p: &Path) -> bool { false }

/// A bare file name: no folder parts, nothing hidden or special.
pub(crate) fn plain(name: &str) -> Result<&str, String> {
    /* (a colon is a letter like any other outside Windows: "12:30 report.pdf") */
    if name.is_empty() || name.starts_with('.') || name.contains(['/', '\\', '\0']) || (cfg!(windows) && name.contains(':')) { Err("Not a plain file name.".into()) } else { Ok(name) }
}

/// Opens the folder picker and remembers the folder. Returns its path, or None when cancelled.
#[tauri::command]
pub async fn pick_watch_folder(app: AppHandle) -> Result<Option<String>, String> {
    let Some(one) = crate::files::one_window(&app) else { return Ok(None) };
    let picked = crate::files::file_dialog(&app).blocking_pick_folder();
    drop(one);
    let Some(picked) = picked else { return Ok(None) };
    let path = picked.into_path().map_err(|e| e.to_string())?.canonicalize().map_err(|e| e.to_string())?;
    change(&app, |list| if !list.contains(&path) { list.push(path.clone()); })?;
    Ok(Some(path.to_string_lossy().to_string()))
}

#[derive(serde::Serialize)]
pub struct Entry { pub name: String, size: u64, modified: u64, busy: bool,
    /// this person may not read it, now or later: not a file that is still arriving
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    refused: bool }

/// The files directly in a folder, in name order, with size, change time and (when asked) whether another program still
/// has them open, to tell when a copy is done. Links and junctions are left out.
pub(crate) fn entries(dir: &Path, ask_busy: bool) -> Result<Vec<Entry>, String> {
    let mut out = vec![];
    for e in std::fs::read_dir(dir).map_err(|e| e.to_string())? {
        let e = e.map_err(|e| e.to_string())?;
        let name = e.file_name().to_string_lossy().to_string();
        match e.metadata() { /* does not follow links */
            Ok(m) if is_link(&m) || !m.is_file() || crate::index::hidden(&m) => {}
            Ok(m) => {
                let modified = m.modified().ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map(|d| d.as_millis() as u64).unwrap_or(0);
                let refused = ask_busy && cfg!(target_os = "linux") && std::fs::File::open(e.path()).is_err_and(|x| x.kind() == std::io::ErrorKind::PermissionDenied);
                out.push(Entry { busy: ask_busy && busy(&e.path()), refused, name, size: m.len(), modified });
            }
            Err(x) if x.kind() == std::io::ErrorKind::NotFound => {} /* gone since the list was read */
            /* a file that cannot be looked at now is still there: in use, not missing */
            Err(_) => if e.file_type().is_ok_and(|t| t.is_file()) { out.push(Entry { name, size: 0, modified: 0, busy: true, refused: false }); },
        }
    }
    out.sort_by(|a, b| a.name.cmp(&b.name));
    Ok(out)
}

/// The files directly in a watched folder. Listing, reading and writing are async so a watched folder's files never load
/// on the window's thread.
#[tauri::command]
pub async fn list_watch_folder(app: AppHandle, path: String) -> Result<Vec<Entry>, String> {
    crate::files::off_thread(move || Ok(entries(&folder(&app, &path)?, true)?.into_iter().filter(|e| plain(&e.name).is_ok() && !e.name.ends_with(".pdfbrick-saving")).collect())).await
}

/// Forgets a folder picked for watching, so it can no longer be read or written through these commands.
#[tauri::command]
pub async fn forget_watch_folder(app: AppHandle, path: String) -> Result<(), String> {
    crate::limits::within(crate::limits::LIST, Err("The folder list could not be changed: a folder is not answering.".into()), move || forget_now(&app, path)).await
}
fn forget_now(app: &AppHandle, path: String) -> Result<(), String> {
    let given = PathBuf::from(&path);
    let gone = given.canonicalize().ok();
    // by the spelling it was kept under, also while its drive is not there; another folder that cannot be reached is kept
    change(app, |list| list.retain(|r| *r != given && gone.as_ref().is_none_or(|g| r != g && r.canonicalize().map_or(true, |c| c != *g))))
}

#[tauri::command]
pub async fn read_watch_file(app: AppHandle, path: String, name: String) -> Result<Response, String> {
    crate::files::off_thread(move || {
        let file = file_in(&folder(&app, &path)?, &name)?;
        crate::files::read_at_most(&file, MAX_BYTES).map_err(|e| e.to_string())?.map(Response::new).ok_or_else(|| "The file is larger than 512 MB.".into())
    }).await
}

/// Writes a result, whole or not at all. A name already there gets " (2)", " (3)"… so nothing is overwritten. Returns the
/// name used.
#[tauri::command]
pub async fn write_watch_file(app: AppHandle, request: Request<'_>) -> Result<String, String> {
    let h = |k: &str| -> Result<String, String> { crate::files::percent_decode(request.headers().get(k).and_then(|v| v.to_str().ok()).ok_or("Missing folder or name.")?) };
    let (dir, name) = (h("x-folder")?, h("x-name")?);
    // a Windows device name (CON.pdf, nul.pdf) would swallow the result: it gets "_" instead (CON_.pdf)
    let want = crate::files::safe_name(plain(&name)?);
    plain(&want)?;
    let bytes = crate::files::body_bytes(&request)?;
    crate::bricks::fits(bytes.len())?;
    crate::files::off_thread(move || {
        let at = crate::cli::write_new(&folder(&app, &dir)?.join(&want), &bytes)?;
        Ok(at.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or(want))
    }).await
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_plain_names() {
        for bad in ["", "..", "../x.pdf", "a/b.pdf", "a\\b.pdf", ".hidden"] { assert!(plain(bad).is_err(), "{bad}"); }
        assert!(plain("Site survey (2).pdf").is_ok());
        assert_eq!(plain("12:30.pdf").is_ok(), !cfg!(windows));
        // device names are written under a safe name, never lost
        assert_eq!(crate::files::safe_name(plain("nul.pdf").unwrap()), "nul_.pdf");
        assert!(plain(&crate::files::safe_name("...")).is_err());
    }

    #[test]
    fn links_are_never_followed() {
        let dir = std::env::temp_dir().join(format!("pdfbrick-watch-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let dir = dir.canonicalize().unwrap();
        let outside = std::env::temp_dir().join(format!("pdfbrick-outside-{}.txt", std::process::id()));
        std::fs::write(&outside, b"secret").unwrap();
        std::fs::write(dir.join("ok.pdf"), b"%PDF-").unwrap();
        assert!(file_in(&dir, "ok.pdf").is_ok());
        #[cfg(unix)]
        {
            std::os::unix::fs::symlink(&outside, dir.join("link.pdf")).unwrap();
            assert!(file_in(&dir, "link.pdf").is_err(), "a link to a file elsewhere is refused");
        }
        std::fs::create_dir(dir.join("Processing")).unwrap();
        assert_eq!(entries(&dir, true).unwrap().iter().map(|e| (e.name.as_str(), e.size, e.busy)).collect::<Vec<_>>(), vec![("ok.pdf", 5, false)]);
        #[cfg(windows)]
        { let _open = std::fs::File::open(dir.join("ok.pdf")).unwrap(); assert!(entries(&dir, true).unwrap()[0].busy, "open in another program, even one that shares it"); }
        #[cfg(target_os = "linux")]
        {
            let read = std::fs::File::open(dir.join("ok.pdf")).unwrap();
            assert!(!entries(&dir, true).unwrap()[0].busy, "only read by another program");
            drop(read);
            let _open = std::fs::OpenOptions::new().append(true).open(dir.join("ok.pdf")).unwrap();
            assert!(entries(&dir, true).unwrap()[0].busy, "still being written");
        }
        let _ = std::fs::remove_dir_all(&dir);
        let _ = std::fs::remove_file(&outside);
    }
}
