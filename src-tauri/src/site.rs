// Web Studio's site folders: a website kept as a folder of pages, one style sheet and its pictures. The folder is
// picked in a dialog this code opens and is remembered, so the page never names a folder itself. Inside it only web
// files (pages, style sheets, pictures, fonts) are listed, read and written, by paths that stay inside the folder:
// no "..", nothing hidden, no links followed. A page can be opened in the PC's own web browser to check it for real.

use crate::runs::is_link;
use std::path::{Component, Path, PathBuf};
use tauri::ipc::{Request, Response};
use tauri::{AppHandle, Manager};

const MAX_BYTES: u64 = 64 * 1024 * 1024;
/// (more than the page takes, which says how many it left out)
const MAX_FILES: usize = 20_000;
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

static LIST: std::sync::Mutex<()> = std::sync::Mutex::new(());
/// Opens the folder picker and remembers the folder. Returns its path, or None when cancelled.
#[tauri::command]
pub async fn pick_site_folder(app: AppHandle) -> Result<Option<String>, String> {
    let Some(one) = crate::files::one_window(&app) else { return Ok(None) };
    let picked = crate::files::file_dialog(&app).blocking_pick_folder();
    drop(one);
    let Some(picked) = picked else { return Ok(None) };
    let path = picked.into_path().map_err(|e| e.to_string())?.canonicalize().map_err(|e| e.to_string())?;
    /* one at a time, and the list swapped in whole (a kill mid-write keeps the old list) */
    let _one = LIST.lock().unwrap_or_else(|e| e.into_inner());
    let mut list = crate::files::saved_folders(&store(&app)?)?;
    if !list.contains(&path) { list.push(path.clone()); }
    /* (one that cannot be reached now, on a drive not plugged in, is kept) */
    let json = serde_json::to_string(&list.iter().map(|p| p.to_string_lossy().to_string()).collect::<Vec<_>>()).map_err(|e| e.to_string())?;
    crate::files::write_atomic(&store(&app)?, json.as_bytes())?;
    Ok(Some(path.to_string_lossy().to_string()))
}

#[derive(serde::Serialize)]
pub struct SiteFile { path: String, size: u64, modified: u64 }

/// The site's web files, with their paths inside it (folders a few levels deep; links, hidden folders and
/// node_modules left out).
#[tauri::command]
pub async fn list_site_files(app: AppHandle, path: String) -> Result<Vec<SiteFile>, String> {
    crate::files::off_thread(move || {
        let root = folder(&app, &path)?;
        recover(&root)?;
        let mut out = vec![];
        let mut todo = vec![(root.clone(), String::new(), 0usize)];
        'all: while let Some((dir, pre, depth)) = todo.pop() {
            for e in std::fs::read_dir(&dir).map_err(|e| e.to_string())?.flatten() {
                let Ok(m) = e.metadata() else { continue };
                let name = e.file_name().to_string_lossy().to_string();
                if is_link(&m) || name.starts_with('.') || name == "node_modules" { continue; }
                let rel = format!("{pre}{name}");
                if m.is_dir() { if depth < 6 { todo.push((e.path(), format!("{rel}/"), depth + 1)); } continue; }
                if m.is_file() && rel_ok(&rel).is_ok() { out.push(SiteFile { path: rel, size: m.len(), modified: m.modified().ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map(|d| d.as_micros() as u64).unwrap_or(0) }); }
                if out.len() >= MAX_FILES { break 'all; }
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
        std::fs::metadata(&file).map_err(|_| "The file is no longer there.".to_string())?;
        crate::files::read_at_most(&file, MAX_BYTES).map_err(|e| e.to_string())?.map(Response::new).ok_or_else(|| "The file is larger than 64 MB.".into())
    }).await
}

/// A file being saved, beside its place until every file of the save is there; and the copy of what it takes the place of.
fn beside(file: &Path, what: &str) -> PathBuf { file.with_file_name(format!(".{}.pdfbrick-{what}", file.file_name().and_then(|n| n.to_str()).unwrap_or("file"))) }
/// The temporary file made anew: what is there by that name (a link, say) is taken away, never written through.
fn fresh(p: &Path) -> std::io::Result<std::fs::File> {
    if std::fs::symlink_metadata(p).is_ok() { std::fs::remove_file(p)?; }
    std::fs::OpenOptions::new().write(true).create_new(true).open(p)
}

/// Writes one of the site's files beside its place; finish_site_files then puts every file of the save in its place.
#[tauri::command]
pub async fn write_site_file(app: AppHandle, request: Request<'_>) -> Result<(), String> {
    let h = |k: &str| -> Result<String, String> { crate::files::percent_decode(request.headers().get(k).and_then(|v| v.to_str().ok()).ok_or("Missing folder or name.")?) };
    let (dir, rel) = (folder(&app, &h("x-folder")?)?, h("x-name")?);
    let bytes = crate::files::body_bytes(&request)?;
    if bytes.len() as u64 > MAX_BYTES { return Err("The file is larger than 64 MB.".into()); }
    crate::files::off_thread(move || stage(&dir, &rel, &bytes)).await
}
fn stage(dir: &Path, rel: &str, bytes: &[u8]) -> Result<(), String> {
    use std::io::Write;
    let tmp = beside(&target(dir, rel, true)?, "saving");
    let mut f = fresh(&tmp).map_err(|e| format!("The site folder could not be written to: {e}"))?;
    f.write_all(bytes).and_then(|_| f.sync_all()).map_err(|e| { let _ = std::fs::remove_file(&tmp); format!("Writing failed: {e}") })
}

/// The note of a save being put in place: what it replaces and what it adds, each with the hash of what was written.
/// There from before the first file is replaced until the last one is (PB-S13), so a save that stopped in between, with
/// PDFBrick or the PC, is taken back whole the next time the folder is used (`recover`).
const NOTE: &str = ".pdfbrick-website-save";
#[derive(serde::Serialize, serde::Deserialize)]
struct Step { rel: String, new: bool, hash: String }
fn hash_of(p: &Path) -> std::io::Result<String> {
    Ok(crate::files::sha256(std::fs::File::open(p)?)?.iter().map(|b| format!("{b:02x}")).collect())
}
/// Takes back a save that stopped part way: the folder is as it was before it. A file changed since by someone else is
/// left as it is, with its earlier copy beside it. What cannot be put back now keeps the note, for the next time.
fn recover(dir: &Path) -> Result<(), String> {
    let note = dir.join(NOTE);
    let Ok(m) = std::fs::symlink_metadata(&note) else { return Ok(()) };
    if is_link(&m) || !m.is_file() { return Err("The note of an earlier save in the folder is not a file PDFBrick made.".into()); }
    let steps: Vec<Step> = std::fs::read(&note).ok().and_then(|b| serde_json::from_slice(&b).ok()).ok_or("The note of an earlier save in the folder cannot be read. Earlier copies are beside the files (names ending in .pdfbrick-before).")?;
    let mut stuck = vec![];
    for s in &steps {
        let Ok(f) = target(dir, &s.rel, false) else { continue };
        let (before, saving) = (beside(&f, "before"), beside(&f, "saving"));
        let now = hash_of(&f).ok();
        let ok = if s.new {
            /* (taken away only while it is still what the save wrote) */
            if now.as_deref() == Some(s.hash.as_str()) { std::fs::remove_file(&f).is_ok() } else { true }
        } else if !before.is_file() || (now.is_some() && now.as_deref() != Some(s.hash.as_str())) {
            /* never reached by the save, or changed since: its copy goes only when it is the same file */
            if before.is_file() && hash_of(&before).ok() == now { let _ = std::fs::remove_file(&before); }
            true
        } else { std::fs::rename(&before, &f).is_ok() };
        if ok { let _ = std::fs::remove_file(&saving); } else { stuck.push(s.rel.clone()); }
    }
    if !stuck.is_empty() { return Err(format!("An earlier save of this folder stopped part way, and these could not be put back yet: {}. Their earlier copies are beside them (names ending in .pdfbrick-before).", stuck.join(", "))); }
    std::fs::remove_file(&note).map_err(|e| format!("Writing failed: {e}"))
}

/// Ends a save: with `keep`, every file written beside its place is put in it, all of them or (when one cannot be) none;
/// without, the files written beside are taken away. Earlier copies are never taken away by that: while a save is not
/// settled they are the only ones left (PB-S01).
#[tauri::command]
pub async fn finish_site_files(app: AppHandle, path: String, rels: Vec<String>, keep: bool) -> Result<(), String> {
    crate::files::off_thread(move || finish(&folder(&app, &path)?, &rels, keep)).await
}
fn finish(dir: &Path, rels: &[String], keep: bool) -> Result<(), String> { finish_by(dir, rels, keep, |p| std::fs::remove_file(p)) }
/// `drop_note`: takes the note of the save away (its own, so that a test can make it fail).
fn finish_by(dir: &Path, rels: &[String], keep: bool, drop_note: impl Fn(&Path) -> std::io::Result<()>) -> Result<(), String> {
    let files: Vec<PathBuf> = rels.iter().map(|r| target(dir, r, false)).collect::<Result<_, _>>()?;
    let clear = |what: &str| for f in &files { let _ = std::fs::remove_file(beside(f, what)); };
    if !keep { clear("saving"); return Ok(()); }
    if std::fs::symlink_metadata(dir.join(NOTE)).is_ok() { return Err("An earlier save of this folder is not settled yet. Open the folder again.".into()); }
    /* first everything that can go wrong without a trace: each file is there, and what it replaces is copied */
    let ready = || -> Result<Vec<Step>, String> {
        let no = |e: std::io::Error| format!("Writing failed: {e}");
        let mut steps = vec![];
        for (f, rel) in files.iter().zip(rels) {
            let made = beside(f, "saving");
            if !std::fs::symlink_metadata(&made).map(|m| m.is_file() && !is_link(&m)).unwrap_or(false) { return Err("A file of the site was not written.".into()); }
            let new = !f.exists();
            if !new {
                let mut to = fresh(&beside(f, "before")).map_err(no)?;
                std::fs::File::open(f).and_then(|mut from| std::io::copy(&mut from, &mut to)).and_then(|_| to.sync_all()).map_err(no)?;
            }
            steps.push(Step { rel: rel.clone(), new, hash: hash_of(&made).map_err(no)? });
        }
        Ok(steps)
    };
    let steps = match ready() { Ok(s) => s, Err(e) => { clear("saving"); clear("before"); return Err(e); } };
    let note = dir.join(NOTE);
    let noted = serde_json::to_vec(&steps).map_err(|e| e.to_string()).and_then(|b| {
        use std::io::Write;
        /* (whole under another name first: a note cut short by a power cut could not be read, and the folder never opened again) */
        let part = beside(&note, "saving");
        let mut f = fresh(&part).map_err(|e| e.to_string())?;
        f.write_all(&b).and_then(|_| f.sync_all()).map_err(|e| e.to_string())?;
        drop(f);
        std::fs::rename(&part, &note).map_err(|e| { let _ = std::fs::remove_file(&part); e.to_string() })
    });
    if let Err(e) = noted { let _ = std::fs::remove_file(&note); clear("saving"); clear("before"); return Err(format!("Writing failed: {e}")); }
    for f in &files {
        if let Err(e) = std::fs::rename(beside(f, "saving"), f) {
            let name = f.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
            return match recover(dir) {
                Ok(()) => { clear("saving"); clear("before"); Err(format!("{name} could not be replaced ({e}). The site in the folder is as it was.")) }
                Err(why) => Err(format!("{name} could not be replaced ({e}). {why}")),
            };
        }
    }
    /* (the note goes first: from here the save stands, and the earlier copies are only copies) */
    /* (a virus scanner can hold it for a moment. A note that stays would take this save back the next time the folder is
       opened, after the person was told of it: so it is taken back now, and said) */
    let mut left = drop_note(&note);
    for wait in [20, 80, 200, 400] { if left.is_ok() { break; } std::thread::sleep(std::time::Duration::from_millis(wait)); left = drop_note(&note); }
    if let Err(e) = left {
        return Err(match recover(dir) { Ok(()) => format!("Writing failed: {e}. The site in the folder is as it was."), Err(why) => format!("Writing failed: {e}. {why}") });
    }
    clear("before");
    Ok(())
}

/// Opens one of the site's pages in the PC's own web browser (the program the PC opens web pages with).
#[tauri::command]
pub fn open_site_page(app: AppHandle, path: String, rel: String) -> Result<(), String> {
    let file = target(&folder(&app, &path)?, &rel, false)?;
    if !file.is_file() || !matches!(file.extension().and_then(|e| e.to_str()).map(|e| e.to_ascii_lowercase()).as_deref(), Some("html" | "htm")) { return Err("Only a page of the site can be opened.".into()); }
    #[cfg(windows)]
    let opened = crate::files::open_shell(&crate::paths::usual(&file));
    #[cfg(target_os = "macos")]
    let opened = std::process::Command::new("open").arg(&file).spawn();
    #[cfg(target_os = "linux")]
    let opened = crate::linux::open(&file);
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
    fn a_save_goes_in_whole_or_not_at_all() {
        let dir = std::env::temp_dir().join(format!("pb-site-save-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let dir = dir.canonicalize().unwrap();
        let (a, b) = ("index.html".to_string(), "img/b.css".to_string());
        std::fs::write(dir.join(&a), "old").unwrap();
        let read = |r: &str| std::fs::read_to_string(dir.join(r)).ok();
        stage(&dir, &a, b"new").unwrap();
        assert_eq!(read(&a).as_deref(), Some("old"), "nothing changes until the end");
        assert!(finish(&dir, &[a.clone(), b.clone()], true).is_err(), "one file was never written");
        assert_eq!(read(&a).as_deref(), Some("old"));
        stage(&dir, &a, b"new").unwrap();
        stage(&dir, &b, b"css").unwrap();
        finish(&dir, &[a.clone(), b.clone()], true).unwrap();
        assert_eq!((read(&a).as_deref(), read(&b).as_deref()), (Some("new"), Some("css")));
        stage(&dir, &a, b"third").unwrap();
        finish(&dir, std::slice::from_ref(&a), false).unwrap();
        assert_eq!(read(&a).as_deref(), Some("new"));
        #[cfg(windows)]
        {
            /* a file another program holds: the one already put in place goes back */
            use std::os::windows::fs::OpenOptionsExt;
            stage(&dir, &a, b"fourth").unwrap();
            stage(&dir, &b, b"fourth").unwrap();
            let held = std::fs::OpenOptions::new().read(true).share_mode(1).open(dir.join(&b)).unwrap();
            assert!(finish(&dir, &[a.clone(), b.clone()], true).is_err());
            drop(held);
            assert_eq!((read(&a).as_deref(), read(&b).as_deref()), (Some("new"), Some("css")));
        }
        let left: Vec<_> = std::fs::read_dir(&dir).unwrap().flatten().filter(|e| e.file_name().to_string_lossy().starts_with('.')).collect();
        assert!(left.is_empty(), "no temporary files stay");
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn a_save_whose_note_cannot_be_taken_away_is_taken_back_at_once() {
        let dir = std::env::temp_dir().join(format!("pb-site-note-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let dir = dir.canonicalize().unwrap();
        let rels = ["a.html".to_string(), "new.html".to_string()];
        std::fs::write(dir.join("a.html"), "old").unwrap();
        for r in &rels { stage(&dir, r, b"new").unwrap(); }
        assert!(finish_by(&dir, &rels, true, |_| Err(std::io::Error::other("held"))).unwrap_err().contains("as it was"));
        assert_eq!(std::fs::read_to_string(dir.join("a.html")).unwrap(), "old");
        assert!(!dir.join("new.html").exists());
        /* held for a moment only: the save stands */
        for r in &rels { stage(&dir, r, b"new").unwrap(); }
        let tries = std::cell::Cell::new(0);
        finish_by(&dir, &rels, true, |p| { tries.set(tries.get() + 1); if tries.get() < 3 { Err(std::io::Error::other("held")) } else { std::fs::remove_file(p) } }).unwrap();
        recover(&dir).unwrap();
        assert_eq!(std::fs::read_to_string(dir.join("a.html")).unwrap(), "new");
        std::fs::remove_dir_all(&dir).unwrap();
    }

    /* PB-S01, PB-S13: a save that stopped after its first file, as PDFBrick or the PC did; then the page's clean-up */
    #[test]
    fn a_save_that_stopped_part_way_is_taken_back_and_its_copies_survive_the_clean_up() {
        let dir = std::env::temp_dir().join(format!("pb-site-stop-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let dir = dir.canonicalize().unwrap();
        let rels: Vec<String> = ["a.html", "b.html", "new.html", "mine.html"].map(String::from).to_vec();
        let read = |r: &str| std::fs::read_to_string(dir.join(r)).ok();
        for r in ["a.html", "b.html", "mine.html"] { std::fs::write(dir.join(r), format!("old {r}")).unwrap(); }
        let mut steps = vec![];
        for r in &rels {
            stage(&dir, r, format!("new {r}").as_bytes()).unwrap();
            let f = dir.join(r);
            if f.exists() { std::fs::copy(&f, beside(&f, "before")).unwrap(); }
            steps.push(Step { rel: r.clone(), new: !f.exists(), hash: hash_of(&beside(&f, "saving")).unwrap() });
        }
        std::fs::write(dir.join(NOTE), serde_json::to_vec(&steps).unwrap()).unwrap();
        /* stopped before b was replaced; mine was replaced, then changed by its owner */
        for r in ["a.html", "new.html", "mine.html"] { std::fs::rename(beside(&dir.join(r), "saving"), dir.join(r)).unwrap(); }
        std::fs::write(dir.join("mine.html"), "changed since").unwrap();
        finish(&dir, &rels, false).unwrap();
        assert!(beside(&dir.join("a.html"), "before").exists(), "the clean-up leaves the earlier copies");
        assert!(finish(&dir, &rels, true).is_err(), "no new save over one not settled");
        recover(&dir).unwrap();
        assert_eq!((read("a.html").as_deref(), read("b.html").as_deref(), read("new.html")), (Some("old a.html"), Some("old b.html"), None));
        assert_eq!(read("mine.html").as_deref(), Some("changed since"));
        assert_eq!(std::fs::read_to_string(beside(&dir.join("mine.html"), "before")).unwrap(), "old mine.html");
        assert!(!dir.join(NOTE).exists() && !beside(&dir.join("b.html"), "before").exists());
        std::fs::remove_dir_all(&dir).unwrap();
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
