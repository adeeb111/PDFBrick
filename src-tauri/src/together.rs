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
/// Gives what was just made in a shared folder to the people the folder is shared with: its group, and what the folder
/// lets that group and everyone else do, never more. Without it a second person could not add to what the first one made.
#[cfg(unix)]
fn share(made: &Path, parent: &Path) {
    use std::os::unix::fs::{fchown, MetadataExt, OpenOptionsExt, PermissionsExt};
    /* (through the file as opened, and only one of this person's own with no other name: somebody else in the folder may
       have put a link to another file in its place) */
    let Ok(f) = std::fs::OpenOptions::new().read(true).custom_flags(libc::O_NOFOLLOW | libc::O_NONBLOCK).open(made) else { return };
    let (Ok(p), Ok(m)) = (std::fs::metadata(parent), f.metadata()) else { return };
    if m.uid() != unsafe { libc::geteuid() } || !(m.is_dir() || (m.is_file() && m.nlink() == 1)) { return; }
    let same = m.gid() == p.gid() || fchown(&f, None, Some(p.gid())).is_ok();
    let mut mode = p.mode() & if m.is_dir() { 0o7777 } else { 0o666 };
    /* (not this person's group to give: whoever is in the file's own group gets what everyone has) */
    if !same { mode = (mode & !0o2070) | ((mode & 0o007) << 3); }
    let _ = f.set_permissions(std::fs::Permissions::from_mode(mode | if m.is_dir() { 0o700 } else { 0o600 }));
}
#[cfg(not(unix))]
fn share(_made: &Path, _parent: &Path) {}

/// An error in words, when it is one the person can do something about.
fn said(e: String) -> String {
    if e.ends_with("(os error 13)") || (cfg!(windows) && e.ends_with("(os error 5)")) { "This folder does not let you read or add files. Ask the person who shares it.".into() } else { e }
}

/// The folder of records in a workspace: a real folder there, never a link out of it.
fn records(dir: &Path, make: bool) -> Result<Option<PathBuf>, String> {
    let p = dir.join(RECORDS);
    if make { match std::fs::create_dir(&p) { Ok(()) => share(&p, dir), Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => {} Err(e) => return Err(e.to_string()) } }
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
    let Some(one) = crate::files::one_window(&app) else { return Ok(None) };
    let picked = crate::files::file_dialog(&app).blocking_pick_folder();
    drop(one);
    let Some(picked) = picked else { return Ok(None) };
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
/// Every version's record. One that cannot be read now (a cloud program is still fetching it) is left out, and so is what
/// is no record. With too many nothing is shown: a part of them would look like all there is.
fn is_record(text: &str) -> bool { serde_json::from_str::<serde_json::Value>(text).is_ok_and(|v| ["id", "doc", "file", "hash"].iter().all(|k| v.get(k).is_some_and(|x| x.is_string()))) }
fn read_records(dir: &Path) -> Result<Vec<Record>, String> { records_up_to(dir, MOST_RECORDS) }
fn records_up_to(dir: &Path, most: usize) -> Result<Vec<Record>, String> {
    let Some(at) = records(dir, false)? else { return Ok(vec![]) };
    let mut out = vec![];
    for e in crate::watch::entries(&at, false)?.into_iter().filter(|e| e.name.ends_with(".json")) {
        let Ok(p) = file_in(&at, &e.name) else { continue };
        if let Ok(Some(b)) = crate::files::read_at_most(&p, MAX_RECORD) { if let Ok(text) = String::from_utf8(b) { if is_record(&text) { out.push(Record { name: e.name, text }); } } }
        if out.len() > most { return Err("This workspace has more records of versions than PDFBrick reads, so none is shown. Its files are all in the folder.".into()); }
    }
    Ok(out)
}
#[tauri::command]
pub async fn together_records(app: AppHandle, path: String) -> Result<Vec<Record>, String> {
    crate::files::off_thread(move || read_records(&folder(&app, &path)?).map_err(said)).await
}

/// The files that lie in the workspace's folder itself, by name, size and time alone: none is read, so none is fetched from
/// a cloud. What an Office program or PDFBrick is just writing is left out.
fn lying(dir: &Path) -> Result<Vec<crate::watch::Entry>, String> {
    Ok(crate::watch::entries(dir, false)?.into_iter().filter(|e| plain(&e.name).is_ok() && !e.name.starts_with("~$") && !e.name.starts_with('.') && !e.name.ends_with(".pdfbrick-saving")).collect())
}
#[tauri::command]
pub async fn together_files(app: AppHandle, path: String) -> Result<Vec<crate::watch::Entry>, String> {
    crate::files::off_thread(move || lying(&folder(&app, &path)?).map_err(said)).await
}

#[tauri::command]
pub async fn together_read(app: AppHandle, path: String, name: String) -> Result<Response, String> {
    crate::files::off_thread(move || {
        let file = file_in(&folder(&app, &path)?, &name)?;
        crate::files::read_at_most(&file, MAX_BYTES).map_err(|e| said(e.to_string()))?.map(Response::new).ok_or_else(|| "The file is larger than 512 MB.".into())
    }).await
}

/// The files added here whose record is not written yet, each as it was when it was added.
type Added = (PathBuf, std::fs::Metadata, std::time::Instant);
static ADDED: std::sync::Mutex<Vec<Added>> = std::sync::Mutex::new(vec![]);
/// (its record comes right after a file; one that never came leaves the file alone)
fn added() -> std::sync::MutexGuard<'static, Vec<Added>> {
    let mut l = ADDED.lock().unwrap_or_else(|e| e.into_inner());
    l.retain(|(_, _, at)| at.elapsed() < std::time::Duration::from_secs(600));
    l
}
/// Whether the file is the very one looked at before, unchanged. (A length and a time can be given to another file; on
/// Linux the file's own number and the time the system keeps cannot.)
fn untouched(m: &std::fs::Metadata, was: &std::fs::Metadata) -> bool {
    #[cfg(unix)]
    { use std::os::unix::fs::MetadataExt; if (m.dev(), m.ino(), m.ctime(), m.ctime_nsec()) != (was.dev(), was.ino(), was.ctime(), was.ctime_nsec()) { return false; } }
    m.is_file() && m.len() == was.len() && m.modified().ok() == was.modified().ok()
}

/// Adds a file or a version's record under a name of its own, and gives the name. A file whose record cannot be written
/// is taken away again, so no file is ever left without one: only the file just added here, and only while it is as it
/// was then.
fn add(dir: &Path, want: &str, bytes: &[u8], record: bool) -> Result<String, String> {
    let put = || -> Result<PathBuf, String> {
        if record && bytes.len() as u64 > MAX_RECORD { return Err("That record is too long.".into()); }
        /* (made before the first file, so a workspace that takes no records takes no file either) */
        let at = records(dir, true)?.ok_or("The folder of versions could not be made.")?;
        let at = if record { at.as_path() } else { dir };
        let made = crate::cli::write_new(&at.join(want), bytes)?;
        share(&made, at);
        Ok(made)
    };
    let made = put();
    if !record {
        let made = made?;
        if let Ok(m) = std::fs::symlink_metadata(&made) { added().push((made.clone(), m, std::time::Instant::now())); }
        return Ok(name_of(&made, want));
    }
    let file = serde_json::from_slice::<serde_json::Value>(bytes).ok().and_then(|v| v.get("file")?.as_str().map(|f| dir.join(f)));
    let mut list = added();
    if let Some((file, was, _)) = list.iter().position(|(p, ..)| Some(p) == file.as_ref()).map(|i| list.swap_remove(i)) {
        /* (nor one that another record names by now) */
        let named = || read_records(dir).map_or(true, |l| l.iter().any(|r| serde_json::from_str::<serde_json::Value>(&r.text).is_ok_and(|v| v["file"].as_str().map(|f| dir.join(f)).as_ref() == Some(&file))));
        if made.is_err() && std::fs::symlink_metadata(&file).is_ok_and(|m| untouched(&m, &was)) && !(records(dir, false).is_ok_and(|r| r.is_some()) && named()) { let _ = std::fs::remove_file(&file); }
    }
    Ok(name_of(&made?, want))
}
fn name_of(p: &Path, want: &str) -> String { p.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_else(|| want.into()) }

/// `add`, for the page: x-record says it is a version's record.
#[tauri::command]
pub async fn together_write(app: AppHandle, request: Request<'_>) -> Result<String, String> {
    let h = |k: &str| -> Result<String, String> { crate::files::percent_decode(request.headers().get(k).and_then(|v| v.to_str().ok()).ok_or("Missing folder or name.")?) };
    let (dir, name, record) = (h("x-folder")?, h("x-name")?, request.headers().contains_key("x-record"));
    let want = crate::files::safe_name(plain(&name)?);
    plain(&want)?;
    let bytes = crate::files::body_bytes(&request)?;
    crate::bricks::fits(bytes.len())?;
    crate::files::off_thread(move || add(&folder(&app, &dir)?, &want, &bytes, record).map_err(said)).await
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
        for n in ["Plan.docx", "~$Plan.docx", ".hidden", "b.pdf.pdfbrick-saving"] { std::fs::write(dir.join(n), b"x").unwrap(); }
        std::fs::create_dir(dir.join("Sub")).unwrap();
        assert_eq!(lying(&dir).unwrap().into_iter().map(|e| e.name).collect::<Vec<_>>(), ["Plan.docx"]);
        for n in ["Plan.docx", "~$Plan.docx", ".hidden", "b.pdf.pdfbrick-saving"] { std::fs::remove_file(dir.join(n)).unwrap(); }
        let at = records(&dir, true).unwrap().unwrap();
        let good = br#"{"id":"aaaaaaaa","doc":"dddddddd","file":"a.pdf","hash":"0"}"#;
        std::fs::write(at.join("a.json"), good).unwrap();
        /* (empty files and other people's never use up the room for the real ones, and too many are said) */
        for i in 0..5 { std::fs::write(at.join(format!("0{i}.json")), if i % 2 == 0 { &b""[..] } else { &b"{}"[..] }).unwrap(); }
        assert_eq!(records_up_to(&dir, 1).unwrap().len(), 1);
        std::fs::write(at.join("c.json"), good).unwrap();
        assert!(records_up_to(&dir, 1).is_err());
        std::fs::remove_file(at.join("c.json")).unwrap();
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
    fn place(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("pdfbrick-together-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir.canonicalize().unwrap()
    }
    #[test]
    fn a_file_without_its_record_is_taken_away_and_nothing_else_is() {
        let dir = place("failed");
        std::fs::write(dir.join("theirs.pdf"), b"theirs").unwrap();
        let long = |file: &str| serde_json::to_vec(&serde_json::json!({ "file": file, "note": "x".repeat(MAX_RECORD as usize) })).unwrap();
        let name = add(&dir, "a.pdf", b"one", false).unwrap();
        assert!(add(&dir, "r.json", &long(&name), true).is_err());
        assert!(!dir.join(&name).exists(), "no file without its record");
        /* a file from before, or one that was not added here, stays whatever the record says */
        assert!(add(&dir, "r.json", &long("theirs.pdf"), true).is_err());
        assert!(add(&dir, "r.json", &long("../theirs.pdf"), true).is_err());
        assert_eq!(std::fs::read(dir.join("theirs.pdf")).unwrap(), b"theirs");
        /* one that has its record stays when a later record of it fails (going back to a version) */
        let name = add(&dir, "a.pdf", b"one", false).unwrap();
        add(&dir, "r.json", format!("{{\"file\":\"{name}\"}}").as_bytes(), true).unwrap();
        assert!(add(&dir, "s.json", &long(&name), true).is_err() && dir.join(&name).exists());
        /* one changed since it was added is somebody's work */
        let name = add(&dir, "b.pdf", b"one", false).unwrap();
        std::fs::write(dir.join(&name), b"longer").unwrap();
        assert!(add(&dir, "t.json", &long(&name), true).is_err() && dir.join(&name).exists());
        #[cfg(unix)]
        {
            /* one put in its place, of the same length and time, is somebody's too */
            let name = add(&dir, "d.pdf", b"one", false).unwrap();
            let time = std::fs::metadata(dir.join(&name)).unwrap().modified().unwrap();
            std::fs::write(dir.join("new"), b"two").unwrap();
            std::fs::File::options().write(true).open(dir.join("new")).unwrap().set_modified(time).unwrap();
            std::fs::rename(dir.join("new"), dir.join(&name)).unwrap();
            assert!(add(&dir, "u.json", &long(&name), true).is_err() && dir.join(&name).exists());
            /* a link put in its place gives nothing to the file it leads to */
            use std::os::unix::fs::PermissionsExt;
            let mode = |p: &Path| std::fs::metadata(p).unwrap().permissions().mode() & 0o777;
            let private = std::env::temp_dir().join(format!("pdfbrick-private-{}", std::process::id()));
            std::fs::write(&private, b"mine").unwrap();
            std::fs::set_permissions(&private, std::fs::Permissions::from_mode(0o600)).unwrap();
            std::fs::set_permissions(&dir, std::fs::Permissions::from_mode(0o777)).unwrap();
            std::os::unix::fs::symlink(&private, dir.join("e.pdf")).unwrap();
            share(&dir.join("e.pdf"), &dir);
            assert_eq!(mode(&private), 0o600);
            std::fs::remove_file(&private).unwrap();
        }
        /* one that has another record by now */
        let name = add(&dir, "g.pdf", b"one", false).unwrap();
        std::fs::write(dir.join(RECORDS).join("other.json"), format!(r#"{{"id":"a","doc":"d","hash":"0","file":"{name}"}}"#)).unwrap();
        assert!(add(&dir, "v.json", &long(&name), true).is_err() && dir.join(&name).exists());
        /* no folder for records: no file either */
        std::fs::remove_dir_all(dir.join(RECORDS)).unwrap();
        std::fs::write(dir.join(RECORDS), b"in the way").unwrap();
        assert!(add(&dir, "c.pdf", b"one", false).is_err() && !dir.join("c.pdf").exists());
        let _ = std::fs::remove_dir_all(&dir);
    }
    #[cfg(unix)]
    #[test]
    fn what_is_made_is_shared_as_the_folder_is_and_no_wider() {
        use std::os::unix::fs::{MetadataExt, PermissionsExt};
        for (folder, sub, file) in [(0o2770, 0o2770, 0o660), (0o2775, 0o2775, 0o664), (0o700, 0o700, 0o600), (0o750, 0o750, 0o640), (0o1777, 0o1777, 0o666)] {
            let dir = place(&format!("mode-{folder:o}"));
            std::fs::set_permissions(&dir, std::fs::Permissions::from_mode(folder)).unwrap();
            let name = add(&dir, "a.pdf", b"one", false).unwrap();
            add(&dir, "r.json", b"{}", true).unwrap();
            let mode = |p: &Path| std::fs::metadata(p).unwrap().mode() & 0o7777;
            assert_eq!((mode(&dir.join(RECORDS)), mode(&dir.join(name)), mode(&dir.join(RECORDS).join("r.json"))), (sub, file, file), "{folder:o}");
            assert_eq!(std::fs::metadata(dir.join(RECORDS)).unwrap().gid(), std::fs::metadata(&dir).unwrap().gid());
            let _ = std::fs::remove_dir_all(&dir);
        }
    }
    /// Two people for real: run as each with PDFBRICK_SHARED=a folder of a group both are in.
    #[cfg(unix)]
    #[test]
    #[ignore = "needs two accounts and a shared folder"]
    fn a_second_person_adds_to_a_shared_folder() {
        let dir = PathBuf::from(std::env::var("PDFBRICK_SHARED").unwrap());
        let me = std::process::id();
        let name = add(&dir, &format!("{me}.pdf"), b"one", false).map_err(said);
        println!("file: {name:?}");
        println!("record: {:?}", add(&dir, &format!("{me}.json"), format!("{{\"file\":\"{me}.pdf\"}}").as_bytes(), true).map_err(said));
        println!("records read: {:?}", read_records(&dir).map(|r| r.len()).map_err(said));
    }
}
