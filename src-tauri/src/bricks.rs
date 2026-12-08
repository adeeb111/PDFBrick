// The disk the automation engine (src/bricks) works through, in the desktop app and from the command line. Only inside
// folders the person chose: folders picked for watching, and the folders typed on a `pdfbrick run FLOW.brickflow`
// command line. Never through a link or junction below such a folder, never with "..", and a rename never replaces a
// file that is there (Windows' MoveFileEx without REPLACE_EXISTING): renaming a file into In\Processing\<run> is how a
// runner takes it, and only one runner can.

use crate::runs::is_link;
use std::path::{Component, Path, PathBuf};
use tauri::ipc::{Request, Response};
use tauri::AppHandle;

const MAX_BYTES: u64 = 512 * 1024 * 1024;

fn roots(app: &AppHandle) -> Vec<PathBuf> {
    crate::watch::picked(app).into_iter().chain(crate::cli::job_folders(app)).filter_map(|r| r.canonicalize().ok()).collect()
}

/// The path, if it is inside a chosen folder: absolute, no "..", and no link between the chosen folder and it.
pub(crate) fn inside(roots: &[PathBuf], path: &str) -> Result<PathBuf, String> {
    let p = Path::new(path);
    if !p.is_absolute() || p.components().any(|c| matches!(c, Component::ParentDir | Component::CurDir)) { return Err("Not a plain path inside a chosen folder.".into()); }
    // the deepest part that is there, resolved; the rest (a file about to be written) added back as typed
    let (mut base, mut rest) = (p.to_path_buf(), vec![]);
    while std::fs::symlink_metadata(&base).is_err() {
        let Some(name) = base.file_name().map(|n| n.to_os_string()) else { return Err("That folder is not there.".into()) };
        rest.push(name);
        if !base.pop() { return Err("That folder is not there.".into()); }
    }
    let real_base = base.canonicalize().map_err(|e| e.to_string())?;
    let full = rest.iter().rev().fold(real_base.clone(), |acc, n| acc.join(n));
    let Some(root) = roots.iter().find(|r| full.starts_with(r)) else { return Err("That is outside the folders chosen for this flow.".into()) };
    // no link anywhere below the chosen folder (the chosen folder itself may be one: the person picked it)
    let mut at = root.clone();
    for c in full.strip_prefix(root).map_err(|e| e.to_string())?.components() {
        at.push(c);
        if let Ok(m) = std::fs::symlink_metadata(&at) { if is_link(&m) { return Err(format!("{} is a link to somewhere else, so it is not used.", at.display())); } }
    }
    Ok(full)
}

#[cfg(windows)]
fn rename_new(from: &Path, to: &Path) -> Result<(), String> {
    use windows::Win32::Storage::FileSystem::{MoveFileExW, MOVE_FILE_FLAGS};
    let w = |p: &Path| -> Vec<u16> { use std::os::windows::ffi::OsStrExt; p.as_os_str().encode_wide().chain([0]).collect() };
    let (a, b) = (w(from), w(to));
    // no MOVEFILE_REPLACE_EXISTING: fails when the name is taken; one step, so two runners never both get the file
    unsafe { MoveFileExW(windows::core::PCWSTR(a.as_ptr()), windows::core::PCWSTR(b.as_ptr()), MOVE_FILE_FLAGS(0)) }.map_err(|e| e.to_string())
}
#[cfg(not(windows))]
fn rename_new(from: &Path, to: &Path) -> Result<(), String> {
    if std::fs::symlink_metadata(to).is_ok() { return Err("A file of that name is there.".into()); }
    std::fs::rename(from, to).map_err(|e| e.to_string())
}

fn op(roots: &[PathBuf], op: &str, path: &str, to: Option<&str>) -> Result<serde_json::Value, String> {
    use serde_json::json;
    let p = inside(roots, path)?;
    match op {
        "list" | "files" => {
            let mut names = vec![];
            for e in std::fs::read_dir(&p).map_err(|e| e.to_string())?.flatten() {
                let Ok(m) = e.metadata() else { continue }; /* does not follow links */
                if op == "files" && (is_link(&m) || !m.is_file()) { continue; }
                names.push(e.file_name().to_string_lossy().to_string());
            }
            names.sort();
            Ok(json!(names))
        }
        "exists" => Ok(json!(std::fs::symlink_metadata(&p).is_ok())),
        /* a file that cannot be looked at is not taken for a plain one: the error goes back, and the runner leaves it */
        "isLink" => std::fs::symlink_metadata(&p).map(|m| json!(is_link(&m))).map_err(|e| e.to_string()),
        /* its size, without reading it (a file over the limit is refused before it is read at all) */
        "size" => { let m = std::fs::symlink_metadata(&p).map_err(|e| e.to_string())?; if is_link(&m) || !m.is_file() { return Err("That is a link or not a file.".into()); } Ok(json!(m.len())) }
        "mkdir" => { if !p.is_dir() { std::fs::create_dir(&p).map_err(|e| e.to_string())?; } Ok(json!(true)) }
        "remove" => {
            let m = std::fs::symlink_metadata(&p).map_err(|e| e.to_string())?;
            // a folder only when it is empty: another runner may have just put a file in it
            if m.is_dir() && !is_link(&m) { std::fs::remove_dir(&p) } else { std::fs::remove_file(&p) }.map_err(|e| e.to_string())?;
            Ok(json!(true))
        }
        "rename" => { let t = inside(roots, to.ok_or("Rename needs where to.")?)?; rename_new(&p, &t)?; Ok(json!(true)) }
        _ => Err("Unknown disk operation.".into()),
    }
}

#[tauri::command]
pub async fn brick_disk(app: AppHandle, op_name: String, path: String, to: Option<String>) -> Result<serde_json::Value, String> {
    let roots = roots(&app);
    crate::files::off_thread(move || op(&roots, &op_name, &path, to.as_deref())).await
}

#[tauri::command]
pub async fn brick_read(app: AppHandle, path: String) -> Result<Response, String> {
    let roots = roots(&app);
    crate::files::off_thread(move || {
        let p = inside(&roots, &path)?;
        let m = std::fs::symlink_metadata(&p).map_err(|_| "The file is no longer there.".to_string())?;
        if is_link(&m) || !m.is_file() { return Err("That is a link or not a file.".into()); }
        if m.len() > MAX_BYTES { return Err("The file is larger than 512 MB.".into()); }
        std::fs::read(&p).map(Response::new).map_err(|e| e.to_string())
    }).await
}

#[tauri::command]
pub async fn brick_write(app: AppHandle, request: Request<'_>) -> Result<(), String> {
    let raw = request.headers().get("x-path").and_then(|v| v.to_str().ok()).ok_or("No path was given.")?;
    let path = crate::watch::urlencoding_decode(raw)?;
    let bytes = crate::files::body_bytes(&request)?;
    let roots = roots(&app);
    crate::files::off_thread(move || {
        let p = inside(&roots, &path)?;
        if std::fs::symlink_metadata(&p).is_ok_and(|m| is_link(&m)) { return Err("That is a link.".into()); }
        use std::io::Write;
        let mut f = std::fs::File::create(&p).map_err(|e| format!("{}: {e}", p.display()))?;
        f.write_all(&bytes).and_then(|_| f.sync_all()).map_err(|e| format!("{}: writing failed: {e}", p.display()))
    }).await
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_inside_chosen_folders_and_never_through_links() {
        let base = std::env::temp_dir().join(format!("pdfbrick-bricks-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&base);
        std::fs::create_dir_all(base.join("In/Processing")).unwrap();
        let base = base.canonicalize().unwrap();
        let roots = vec![base.join("In")];
        let s = |p: PathBuf| p.to_string_lossy().to_string();
        assert!(inside(&roots, &s(base.join("In/a.pdf"))).is_ok(), "a new file inside");
        assert!(inside(&roots, &s(base.join("In/Processing/run-1/a.pdf"))).is_ok(), "a file in a folder about to be made");
        assert!(inside(&roots, &s(base.join("Elsewhere/a.pdf"))).is_err(), "outside");
        assert!(inside(&roots, &format!("{}/../x", s(base.join("In")))).is_err(), "..");
        assert!(inside(&roots, "a.pdf").is_err(), "not absolute");
        #[cfg(unix)]
        {
            std::os::unix::fs::symlink(std::env::temp_dir(), base.join("In/Done")).unwrap();
            assert!(inside(&roots, &s(base.join("In/Done/x.pdf"))).is_err(), "through a link");
        }
        std::fs::write(base.join("In/a.pdf"), b"1").unwrap();
        std::fs::write(base.join("In/b.pdf"), b"2").unwrap();
        assert!(op(&roots, "rename", &s(base.join("In/a.pdf")), Some(&s(base.join("In/b.pdf")))).is_err(), "never replaces a file");
        assert!(op(&roots, "rename", &s(base.join("In/a.pdf")), Some(&s(base.join("In/Processing/a.pdf")))).is_ok());
        assert!(op(&roots, "rename", &s(base.join("In/a.pdf")), Some(&s(base.join("In/Processing/c.pdf")))).is_err(), "taken once only");
        std::fs::write(base.join("In/Processing/keep.pdf"), b"3").unwrap();
        assert!(op(&roots, "remove", &s(base.join("In/Processing")), None).is_err(), "a folder with something in it stays");
        let _ = std::fs::remove_dir_all(&base);
    }
}
