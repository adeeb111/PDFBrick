// Web Studio's site folders: a website kept as a folder of pages, one style sheet and its pictures. The folder is
// picked in a dialog this code opens and is remembered, so the page never names a folder itself. Inside it only web
// files (pages, style sheets, pictures, fonts) are listed, read and written, by paths that stay inside the folder:
// no "..", nothing hidden, no links followed. A page can be opened in the PC's own web browser to check it for real.

use crate::runs::is_link;
use std::path::{Component, Path, PathBuf};
use tauri::ipc::{Request, Response};
use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::DialogExt;

const MAX_BYTES: u64 = 64 * 1024 * 1024;
const MAX_FILES: usize = 5000;
/// The kinds of file a website is made of: nothing that runs on the PC.
pub const WEB: &[&str] = &["html", "htm", "css", "js", "mjs", "json", "txt", "xml", "webmanifest", "png", "jpg", "jpeg", "gif", "webp", "avif", "svg", "ico", "bmp", "woff", "woff2", "ttf", "otf", "mp4", "webm", "mp3", "ogg", "wav", "pdf"];

fn store(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join("site-folders.json"))
}
fn roots(app: &AppHandle) -> Vec<PathBuf> {
    store(app).ok().and_then(|p| std::fs::read_to_string(p).ok()).and_then(|s| serde_json::from_str::<Vec<String>>(&s).ok()).unwrap_or_default().into_iter().map(PathBuf::from).collect()
}
/// The folder, if it is one the person picked for a site (after resolving links and "..").
fn folder(app: &AppHandle, path: &str) -> Result<PathBuf, String> {
    let real = Path::new(path).canonicalize().map_err(|_| "That folder is no longer there.".to_string())?;
    if roots(app).iter().filter_map(|r| r.canonicalize().ok()).any(|r| r == real) { Ok(real) } else { Err("That folder was not picked for a website.".into()) }
}

/// A path inside a site: folders and a file name with a web file's extension; nothing hidden, no "..", no drive.
pub fn rel_ok(rel: &str) -> Result<Vec<&str>, String> {
    let parts: Vec<&str> = rel.split('/').collect();
    let bad = |s: &&str| s.is_empty() || s.starts_with('.') || s.contains(['\\', ':', '\0', '*', '?', '"', '<', '>', '|']) || s.ends_with([' ', '.']);
    if rel.len() > 400 || parts.len() > 8 || parts.iter().any(bad) { return Err("Not a path inside the site.".into()); }
    let ext = parts.last().and_then(|n| n.rsplit_once('.')).map(|(_, e)| e.to_ascii_lowercase()).unwrap_or_default();
    if !WEB.contains(&ext.as_str()) { return Err("Only a website's own files are kept in a site folder.".into()); }
    if parts.iter().any(|p| crate::files::safe_name(p) != *p) { return Err("That name cannot be used on Windows.".into()); }
    Ok(parts)
}

/// Where a path inside the site is on disk: every folder on the way real (not a link) and inside the site; the folders
/// made when `make` is set. The file itself may not be there yet.
fn target(dir: &Path, rel: &str, make: bool) -> Result<PathBuf, String> {
    let parts = rel_ok(rel)?;
    let mut cur = dir.to_path_buf();
    for seg in &parts[..parts.len() - 1] {
        cur = cur.join(seg);
        match std::fs::symlink_metadata(&cur) {
            Ok(m) if is_link(&m) || !m.is_dir() => return Err(format!("{seg} in the site is a link or not a folder, so it is not used.")),
            Ok(_) => {}
            Err(_) if make => std::fs::create_dir(&cur).map_err(|e| e.to_string())?,
            Err(_) => return Err("The file is no longer there.".into()),
        }
    }
    let file = cur.join(parts[parts.len() - 1]);
    if let Ok(m) = std::fs::symlink_metadata(&file) { if is_link(&m) || !m.is_file() { return Err("That is a link or not a file, so it is not used.".into()); } }
    let parent = file.parent().ok_or("Not a path inside the site.")?.canonicalize().map_err(|e| e.to_string())?;
    if !parent.starts_with(dir) || parent.components().any(|c| matches!(c, Component::ParentDir)) { return Err("The path leads outside the site.".into()); }
    Ok(parent.join(file.file_name().ok_or("Not a path inside the site.")?))
}

/// Opens the folder picker and remembers the folder. Returns its path, or None when cancelled.
#[tauri::command]
pub async fn pick_site_folder(app: AppHandle) -> Result<Option<String>, String> {
    let Some(picked) = app.dialog().file().blocking_pick_folder() else { return Ok(None) };
    let path = picked.into_path().map_err(|e| e.to_string())?.canonicalize().map_err(|e| e.to_string())?;
    let mut list = roots(&app);
    if !list.contains(&path) { list.push(path.clone()); }
    list.retain(|p| p.exists());
    let json = serde_json::to_string(&list.iter().map(|p| p.to_string_lossy().to_string()).collect::<Vec<_>>()).map_err(|e| e.to_string())?;
    std::fs::write(store(&app)?, json).map_err(|e| e.to_string())?;
    Ok(Some(path.to_string_lossy().to_string()))
}

#[derive(serde::Serialize)]
pub struct SiteFile { path: String, size: u64 }

/// The site's web files, with their paths inside it (folders a few levels deep; links, hidden folders and
/// node_modules left out).
#[tauri::command]
pub async fn list_site_files(app: AppHandle, path: String) -> Result<Vec<SiteFile>, String> {
    crate::files::off_thread(move || {
        let root = folder(&app, &path)?;
        let mut out = vec![];
        let mut todo = vec![(root.clone(), String::new(), 0usize)];
        while let Some((dir, pre, depth)) = todo.pop() {
            for e in std::fs::read_dir(&dir).map_err(|e| e.to_string())?.flatten() {
                let Ok(m) = e.metadata() else { continue };
                let name = e.file_name().to_string_lossy().to_string();
                if is_link(&m) || name.starts_with('.') || name == "node_modules" { continue; }
                let rel = format!("{pre}{name}");
                if m.is_dir() { if depth < 6 { todo.push((e.path(), format!("{rel}/"), depth + 1)); } continue; }
                if m.is_file() && rel_ok(&rel).is_ok() { out.push(SiteFile { path: rel, size: m.len() }); }
                if out.len() >= MAX_FILES { return Ok(out); }
            }
        }
        out.sort_by(|a, b| a.path.cmp(&b.path));
        Ok(out)
    }).await
}

#[tauri::command]
pub async fn read_site_file(app: AppHandle, path: String, rel: String) -> Result<Response, String> {
    crate::files::off_thread(move || {
        let file = target(&folder(&app, &path)?, &rel, false)?;
        if std::fs::metadata(&file).map_err(|_| "The file is no longer there.".to_string())?.len() > MAX_BYTES { return Err("The file is larger than 64 MB.".into()); }
        std::fs::read(&file).map(Response::new).map_err(|e| e.to_string())
    }).await
}

/// Writes one of the site's files, in place of the one there (written beside it first, then put in its place, so a
/// failed write never leaves half a page).
#[tauri::command]
pub async fn write_site_file(app: AppHandle, request: Request<'_>) -> Result<(), String> {
    let h = |k: &str| -> Result<String, String> { crate::watch::urlencoding_decode(request.headers().get(k).and_then(|v| v.to_str().ok()).ok_or("Missing folder or name.")?) };
    let (dir, rel) = (folder(&app, &h("x-folder")?)?, h("x-name")?);
    let bytes = crate::files::body_bytes(&request)?;
    if bytes.len() as u64 > MAX_BYTES { return Err("The file is larger than 64 MB.".into()); }
    crate::files::off_thread(move || {
        let file = target(&dir, &rel, true)?;
        let tmp = file.with_file_name(format!(".{}.pdfbrick-saving", file.file_name().and_then(|n| n.to_str()).unwrap_or("file")));
        {
            use std::io::Write;
            let mut f = std::fs::File::create(&tmp).map_err(|e| format!("The site folder could not be written to: {e}"))?;
            f.write_all(&bytes).and_then(|_| f.sync_all()).map_err(|e| { let _ = std::fs::remove_file(&tmp); format!("Writing failed: {e}") })?;
        }
        std::fs::rename(&tmp, &file).map_err(|e| { let _ = std::fs::remove_file(&tmp); format!("Writing failed: {e}") })
    }).await
}

/// Opens one of the site's pages in the PC's own web browser (the program the PC opens web pages with).
#[tauri::command]
pub fn open_site_page(app: AppHandle, path: String, rel: String) -> Result<(), String> {
    let file = target(&folder(&app, &path)?, &rel, false)?;
    if !file.is_file() || !matches!(file.extension().and_then(|e| e.to_str()).map(|e| e.to_ascii_lowercase()).as_deref(), Some("html" | "htm")) { return Err("Only a page of the site can be opened.".into()); }
    #[cfg(windows)]
    let opened = std::process::Command::new("explorer").arg(&file).spawn();
    #[cfg(target_os = "macos")]
    let opened = std::process::Command::new("open").arg(&file).spawn();
    #[cfg(all(unix, not(target_os = "macos")))]
    let opened = std::process::Command::new("xdg-open").arg(&file).spawn();
    opened.map(|_| ()).map_err(|e| format!("The page could not be opened: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_web_files_inside_the_site() {
        assert!(rel_ok("index.html").is_ok() && rel_ok("img/logo.png").is_ok() && rel_ok("css/site.css").is_ok());
        for bad in ["../x.html", "a/../b.html", "/etc/x.html", "C:/x.html", ".git/config.html", "a//b.html", "run.exe", "x.bat", "img\\a.png", "CON.html", "a.html.", "", "a/b/c/d/e/f/g/h/i.html"] {
            assert!(rel_ok(bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn writes_stay_inside_and_never_follow_links() {
        let dir = std::env::temp_dir().join(format!("pb-site-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let dir = dir.canonicalize().unwrap();
        let f = target(&dir, "img/a.png", true).unwrap();
        assert!(f.starts_with(&dir) && dir.join("img").is_dir());
        assert!(target(&dir, "nope/a.png", false).is_err(), "folders made only when writing");
        #[cfg(unix)]
        {
            let out = std::env::temp_dir().join(format!("pb-site-out-{}", std::process::id()));
            std::fs::create_dir_all(&out).unwrap();
            std::os::unix::fs::symlink(&out, dir.join("linked")).unwrap();
            assert!(target(&dir, "linked/a.png", true).is_err(), "a linked folder is not followed");
            std::os::unix::fs::symlink(out.join("x.html"), dir.join("x.html")).unwrap();
            assert!(target(&dir, "x.html", true).is_err(), "a linked file is not written through");
            std::fs::remove_dir_all(&out).unwrap();
        }
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
