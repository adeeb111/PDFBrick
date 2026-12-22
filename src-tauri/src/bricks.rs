// The disk the automation engine (src/bricks) works through, in the desktop app and from the command line. Only inside
// folders the person chose: folders picked for watching, and the folders typed on a `pdfbrick run FLOW.brickflow`
// command line (for a file typed there, only its own folder, not the folders inside it). Never through a link or
// junction below such a folder, never with "..", and a rename never replaces a file that is there: renaming a file into
// In\Processing\<run> is how a runner takes it, and only one runner can.

use crate::runs::is_link;
use std::path::{Path, PathBuf};
use tauri::ipc::{Request, Response};
use tauri::AppHandle;

/// The most one read or write carries (a combined result can be larger than any one file taken in: src/bricks/safe.ts).
const MAX_BYTES: u64 = 2 * 1024 * 1024 * 1024 - 1;
/// Where the engine keeps a run's results until they are all written.
const RUNS: &str = ".pdfbrick-run";

/// A folder the engine may work in. `only_here`: not in the folders inside it (a file was typed, not its folder).
/// `within`: the folders it must be in, wherever it leads when it is used (a run for an AI app); none: anywhere.
pub(crate) struct Root { pub path: PathBuf, pub only_here: bool, pub within: Vec<PathBuf> }

fn roots(app: &AppHandle) -> Vec<Root> {
    let own = crate::cli::job_folders(app);
    /* (an AI app's run: only the folders it was started with, not those the person picked for watching) */
    match crate::cli::ai_run(app) { Ok(false) => crate::watch::picked(app).into_iter().map(|path| Root { path, only_here: false, within: vec![] }).chain(own).collect(), Ok(true) => own, Err(_) => vec![] }
}

/// A path's parts as they are written, without Windows' \\?\ in front. Both slashes part a path there, also after
/// \\?\, where Windows itself would take "In/../x" for one name.
fn written(p: &Path) -> Vec<String> {
    let s = p.to_string_lossy().to_string();
    if !cfg!(windows) { return s.split('/').filter(|x| !x.is_empty()).map(String::from).collect(); }
    let s = s.strip_prefix(r"\\?\UNC\").or_else(|| s.strip_prefix(r"\\?\")).unwrap_or(&s);
    s.split(['\\', '/']).filter(|x| !x.is_empty()).map(String::from).collect()
}
/// The same, as they are compared: on Windows without regard to case.
fn parts(p: &Path) -> Vec<String> { written(p).into_iter().map(|x| if cfg!(windows) { x.to_lowercase() } else { x }).collect() }

/// The path, if it is inside a chosen folder: absolute, no "..", and no link between the chosen folder and it. The chosen
/// folder itself may be a link (the person picked it).
pub(crate) fn inside(roots: &[Root], path: &str) -> Result<PathBuf, String> {
    let p = Path::new(path);
    if !p.is_absolute() || written(p).iter().any(|x| x == ".." || x == ".") { return Err("Not a plain path inside a chosen folder.".into()); }
    let want = parts(p);
    let mut why = "That is outside the folders chosen for this flow.".to_string();
    for r in roots {
        /* the folder as it was chosen, or as it resolves (a short name, a link the person picked): the parts after it
           are looked at from the resolved folder either way, so check and use name the same place */
        let root = [Some(parts(&r.path)), r.path.canonicalize().ok().map(|c| parts(&c))].into_iter().flatten().find(|root| want.starts_with(root));
        let Some(root) = root else { continue };
        match below(r, p, want.len() - root.len()) { Ok(full) => return Ok(full), Err(e) => why = e }
    }
    Err(why)
}

/// The last `n` parts of `p` under the chosen folder, each one looked at.
fn below(r: &Root, p: &Path, n: usize) -> Result<PathBuf, String> {
    let mut at = r.path.canonicalize().map_err(|e| format!("{} cannot be reached now ({e}).", r.path.display()))?;
    if !r.within.is_empty() && !r.within.iter().any(|w| at.starts_with(w)) { return Err("That is not in a folder PDFBrick may use here.".into()); }
    if n == 0 { return Ok(at); }
    let all = written(p);
    let names = &all[all.len() - n..];
    if r.only_here && n > 1 && names[0] != RUNS { return Err("That is outside the folders chosen for this flow.".into()); }
    for (i, name) in names.iter().enumerate() {
        /* "a.pdf:hidden" is a second content of a.pdf on Windows, which no list of files shows */
        if cfg!(windows) && name.contains(':') { return Err("Not a plain file name.".into()); }
        at.push(name);
        let Ok(m) = std::fs::symlink_metadata(&at) else { continue };
        if is_link(&m) { return Err(format!("{} is a link to somewhere else, so it is not used.", at.display())); }
        if i + 1 < names.len() && !m.is_dir() { return Err(format!("{} is a file, not a folder.", at.display())); }
    }
    Ok(at)
}

/// A path about to be made: never the chosen folder itself, and a name Windows keeps as it is written (not a device such
/// as NUL, which swallows what is written to it, and no dot or space at the end).
fn new_path(roots: &[Root], path: &str) -> Result<PathBuf, String> {
    let p = changeable(roots, path)?;
    let name = p.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
    if cfg!(windows) && crate::files::safe_name(&name) != name { return Err(format!("{name} is not a name Windows can keep.")); }
    Ok(p)
}
/// A path to change: anything inside a chosen folder, never a chosen folder itself.
fn changeable(roots: &[Root], path: &str) -> Result<PathBuf, String> {
    let p = inside(roots, path)?;
    if roots.iter().any(|r| parts(&r.path) == parts(Path::new(path)) || r.path.canonicalize().is_ok_and(|c| c == p)) { return Err("A chosen folder itself is never moved, removed or written over.".into()); }
    Ok(p)
}

/// Windows: MoveFileEx is not enough. It opens the file by its name, letting others delete and rename it meanwhile, and
/// then renames whatever that handle has become: two runners moving one file both succeed, the second taking it out of
/// the first one's folder (seen on Windows 11, about every other file of three runners on one folder). So the file is
/// opened here without letting anyone else delete or rename it while it is open (that open fails while another runner
/// holds it), and renamed through that handle, never over a file that is there.
#[cfg(windows)]
pub(crate) fn rename_new(from: &Path, to: &Path) -> Result<(), String> {
    use std::os::windows::ffi::OsStrExt;
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::Storage::FileSystem::{CreateFileW, FileRenameInfo, SetFileInformationByHandle, DELETE, FILE_FLAG_BACKUP_SEMANTICS, FILE_FLAG_OPEN_REPARSE_POINT, FILE_READ_ATTRIBUTES, FILE_RENAME_INFO, FILE_SHARE_MODE, FILE_SHARE_READ, FILE_SHARE_WRITE, OPEN_EXISTING, SYNCHRONIZE};
    let a: Vec<u16> = from.as_os_str().encode_wide().chain([0]).collect();
    let b: Vec<u16> = to.as_os_str().encode_wide().collect();
    /* (backup semantics: a folder too, as a stopped run's folder is taken; the link itself, never where it leads) */
    let h = unsafe { CreateFileW(windows::core::PCWSTR(a.as_ptr()), DELETE.0 | SYNCHRONIZE.0 | FILE_READ_ATTRIBUTES.0, FILE_SHARE_MODE(FILE_SHARE_READ.0 | FILE_SHARE_WRITE.0), None, OPEN_EXISTING, FILE_FLAG_BACKUP_SEMANTICS | FILE_FLAG_OPEN_REPARSE_POINT, None) }.map_err(|e| e.to_string())?;
    let head = std::mem::offset_of!(FILE_RENAME_INFO, FileName);
    let size = head + (b.len() + 1) * 2;
    /* u64s: the buffer is aligned as the structure needs; all zero, so ReplaceIfExists is false and no RootDirectory */
    let mut buf = vec![0u64; size.div_ceil(8)];
    let info = buf.as_mut_ptr().cast::<FILE_RENAME_INFO>();
    unsafe {
        (*info).FileNameLength = (b.len() * 2) as u32;
        std::ptr::copy_nonoverlapping(b.as_ptr(), std::ptr::addr_of_mut!((*info).FileName).cast::<u16>(), b.len());
    }
    let done = unsafe { SetFileInformationByHandle(h, FileRenameInfo, info.cast(), size as u32) }.map_err(|e| e.to_string());
    let _ = unsafe { CloseHandle(h) };
    done
}
#[cfg(not(windows))]
pub(crate) fn rename_new(from: &Path, to: &Path) -> Result<(), String> {
    use std::{ffi::CString, os::unix::ffi::OsStrExt};
    let c = |p: &Path| CString::new(p.as_os_str().as_bytes()).map_err(|e| e.to_string());
    let (a, b) = (c(from)?, c(to)?);
    // one step that fails when the name is taken, as on Windows
    #[cfg(target_os = "linux")]
    let done = unsafe { libc::syscall(libc::SYS_renameat2, libc::AT_FDCWD, a.as_ptr(), libc::AT_FDCWD, b.as_ptr(), libc::RENAME_NOREPLACE) } == 0;
    #[cfg(target_os = "macos")]
    let done = unsafe { libc::renamex_np(a.as_ptr(), b.as_ptr(), libc::RENAME_EXCL) } == 0;
    #[cfg(not(any(target_os = "linux", target_os = "macos")))]
    let done = { let _ = (&a, &b); false };
    if done { return Ok(()); }
    let e = std::io::Error::last_os_error();
    if !matches!(e.raw_os_error(), Some(libc::EINVAL | libc::ENOSYS | libc::ENOTSUP)) { return Err(e.to_string()); }
    // a drive that cannot do that (some network ones): looked at first, then renamed
    if std::fs::symlink_metadata(to).is_ok() { return Err("A file of that name is there.".into()); }
    std::fs::rename(from, to).map_err(|e| e.to_string())
}

fn op(roots: &[Root], op: &str, path: &str, to: Option<&str>) -> Result<serde_json::Value, String> {
    use serde_json::json;
    let text = |e: std::io::Error| e.to_string();
    match op {
        "list" => {
            let mut names = std::fs::read_dir(inside(roots, path)?).map_err(text)?.map(|e| e.map(|e| e.file_name().to_string_lossy().to_string())).collect::<Result<Vec<_>, _>>().map_err(text)?;
            names.sort();
            Ok(json!(names))
        }
        "files" => Ok(json!(crate::watch::entries(&inside(roots, path)?, false)?.into_iter().map(|e| e.name).collect::<Vec<_>>())),
        "entries" => Ok(json!(crate::watch::entries(&inside(roots, path)?, true)?)),
        "exists" => match std::fs::symlink_metadata(inside(roots, path)?) {
            Ok(_) => Ok(json!(true)),
            Err(e) if matches!(e.kind(), std::io::ErrorKind::NotFound | std::io::ErrorKind::NotADirectory) => Ok(json!(false)),
            /* (not allowed to look, or the network is gone: neither yes nor no) */
            Err(e) => Err(text(e)),
        },
        /* (a link anywhere on the way is refused by `inside`, so what can be asked about and is there is none) */
        "isLink" => match inside(roots, path) { Ok(_) => Ok(json!(false)), Err(e) if e.contains("is a link") => Ok(json!(true)), Err(e) => Err(e) },
        "mkdir" => { let p = inside(roots, path)?; if !p.is_dir() { std::fs::create_dir(new_path(roots, path)?).map_err(text)?; } Ok(json!(true)) }
        "remove" => {
            let p = changeable(roots, path)?;
            // a folder only when it is empty: another runner may have just put a file in it
            if std::fs::symlink_metadata(&p).map_err(text)?.is_dir() { std::fs::remove_dir(&p) } else { std::fs::remove_file(&p) }.map_err(text)?;
            Ok(json!(true))
        }
        "rename" => {
            let (from, to) = (changeable(roots, path)?, to.ok_or("Rename needs where to.")?);
            let t = changeable(roots, to)?;
            /* (a file keeps its own name, whatever it is, when it is moved) */
            if t.file_name() != from.file_name() { new_path(roots, to)?; }
            rename_new(&from, &t)?;
            crate::kept::renamed(&from, &t);
            Ok(json!(true))
        }
        _ => Err("Unknown disk operation.".into()),
    }
}

#[tauri::command]
pub async fn brick_disk(app: AppHandle, op_name: String, path: String, to: Option<String>) -> Result<serde_json::Value, String> {
    crate::files::off_thread(move || {
        if crate::cli::ai_run(&app)? && op_name == "rename" { result_name(Path::new(&path), Path::new(to.as_deref().unwrap_or_default()))?; }
        op(&roots(&app), &op_name, &path, to.as_deref())
    }).await
}
/// A result put in its place by an AI app's run has a name such a run may give (cli.rs for_ai_name): a run folder that was
/// left in the person's folder by something else cannot name one either.
fn result_name(from: &Path, to: &Path) -> Result<(), String> {
    let name = to.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
    if written(from).iter().any(|x| x == RUNS) && !written(to).iter().any(|x| x == RUNS) && !crate::cli::ai_name_ok(&name) { return Err(format!("an AI app may not write a file called {name}")); }
    Ok(())
}

/// A file's bytes, or only its first `head`.
#[tauri::command]
pub async fn brick_read(app: AppHandle, path: String, head: Option<u64>) -> Result<Response, String> {
    crate::files::off_thread(move || read(&roots(&app), &path, head).map(Response::new)).await
}
fn read(roots: &[Root], path: &str, head: Option<u64>) -> Result<Vec<u8>, String> {
    let p = inside(roots, path)?;
    if !std::fs::symlink_metadata(&p).map_err(|_| "The file is no longer there.".to_string())?.is_file() { return Err("That is not a file.".into()); }
    if let Some(n) = head {
        use std::io::Read;
        let mut b = vec![];
        std::fs::File::open(&p).and_then(|f| f.take(n.min(65_536)).read_to_end(&mut b)).map_err(|e| e.to_string())?;
        return Ok(b);
    }
    crate::files::read_at_most(&p, MAX_BYTES).map_err(|e| e.to_string())?.ok_or_else(|| "The file is larger than 2 GB.".into())
}

#[tauri::command]
pub async fn brick_write(app: AppHandle, request: Request<'_>) -> Result<(), String> {
    let raw = request.headers().get("x-path").and_then(|v| v.to_str().ok()).ok_or("No path was given.")?;
    let path = crate::files::percent_decode(raw)?;
    let bytes = crate::files::body_bytes(&request)?;
    crate::files::off_thread(move || {
        let ai = crate::cli::ai_run(&app)?;
        /* (a result is written as a number in the run's folder, then renamed: safe.ts) */
        let result = ai && Path::new(&path).file_name().is_some_and(|n| n.to_string_lossy().bytes().all(|b| b.is_ascii_digit()));
        write(&roots(&app), &path, &bytes)?;
        if result { crate::cli::result_for_ai(&app, Path::new(&path)).inspect_err(|_| { let _ = std::fs::remove_file(&path); })?; }
        Ok(())
    }).await
}
/// Whole or not at all: a crash never leaves half a file under its name.
fn write(roots: &[Root], path: &str, bytes: &[u8]) -> Result<(), String> {
    let p = new_path(roots, path)?;
    fits(bytes.len())?;
    crate::files::write_atomic(&p, bytes)
}
/// Every result a tool writes (here, a command-line run's, a watched folder's) is at most 2 GB.
pub(crate) fn fits(len: usize) -> Result<(), String> {
    if len as u64 > MAX_BYTES { Err("The result is larger than 2 GB.".into()) } else { Ok(()) }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn an_ai_apps_run_stays_in_its_folders_and_names() {
        let base = std::env::temp_dir().join(format!("pdfbrick-bricks-ai-{}", crate::runs::new_name())); for d in ["Docs/In", "Else"] { std::fs::create_dir_all(base.join(d)).unwrap(); }
        std::fs::write(base.join("Docs/In/a.pdf"), "x").unwrap(); std::fs::write(base.join("Else/b.pdf"), "x").unwrap();
        let within = vec![base.join("Docs").canonicalize().unwrap()];
        let at = |d: &str, f: &str| inside(&[Root { path: base.join(d), only_here: false, within: within.clone() }], &base.join(d).join(f).to_string_lossy());
        assert!(at("Docs/In", "a.pdf").is_ok() && at("Else", "b.pdf").is_err());
        #[cfg(unix)] { std::fs::remove_dir_all(base.join("Docs/In")).unwrap(); std::os::unix::fs::symlink(base.join("Else"), base.join("Docs/In")).unwrap(); assert!(at("Docs/In", "b.pdf").is_err(), "a folder swapped for a link"); }
        let run = base.join("Docs/.pdfbrick-run/1/0");
        assert!(result_name(&run, &base.join("Docs/x.pdf")).is_ok() && result_name(&run, &base.join("Docs/x.bat")).is_err() && result_name(&run, &base.join("Docs/CLAUDE.md")).is_err());
        /* (an original keeps its own name when it moves) */
        assert!(result_name(&base.join("Docs/In/Processing/1/x.bat"), &base.join("Docs/In/Review/x.bat")).is_ok());
        let _ = std::fs::remove_dir_all(base);
    }
    #[test]
    fn every_written_result_is_at_most_2_gb() {
        assert!(fits(MAX_BYTES as usize).is_ok());
        assert!(fits(MAX_BYTES as usize + 1).is_err());
        /* the command line's and the watched folders' writes are held to it too */
        let held = concat!("crate::bricks::", "fits(bytes.len())?;");
        assert!(include_str!("cli.rs").contains(held));
        assert!(include_str!("watch.rs").contains(held));
    }
    #[test]
    fn only_inside_chosen_folders_and_never_through_links() {
        let base = std::env::temp_dir().join(format!("pdfbrick-bricks-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&base);
        std::fs::create_dir_all(base.join("In/Processing")).unwrap();
        let base = base.canonicalize().unwrap();
        let roots = vec![Root { path: base.join("In"), only_here: false, within: vec![] }];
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
        // the chosen folder itself stays, names Windows cannot keep are refused, a path under a file is none
        assert!(op(&roots, "rename", &s(base.join("In")), Some(&s(base.join("In/Processing/x")))).is_err() && op(&roots, "remove", &s(base.join("In")), None).is_err());
        assert!(inside(&roots, &s(base.join("In/b.pdf/c.pdf"))).unwrap_err().contains("is a file"));
        write(&roots, &s(base.join("In/new.pdf")), b"12345678").unwrap();
        assert_eq!(read(&roots, &s(base.join("In/new.pdf")), Some(3)).unwrap(), b"123");
        assert_eq!(read(&roots, &s(base.join("In/new.pdf")), None).unwrap(), b"12345678");
        #[cfg(windows)]
        for bad in ["NUL", "con.pdf", "b.pdf:hidden", "x. "] { assert!(write(&roots, &format!(r"{}\{bad}", s(base.join("In"))), b"1").is_err(), "{bad}"); }
        assert_eq!(op(&roots, "files", &s(base.join("In")), None).unwrap(), serde_json::json!(["b.pdf", "new.pdf"]));
        assert_eq!(op(&roots, "exists", &s(base.join("In/none.pdf")), None).unwrap(), false);
        // a file was typed, not its folder: only there, and where the results are put together
        let one = vec![Root { path: base.join("In"), only_here: true, within: vec![] }];
        assert!(inside(&one, &s(base.join("In/b.pdf"))).is_ok() && inside(&one, &s(base.join("In/.pdfbrick-run/run-1/0"))).is_ok());
        assert!(inside(&one, &s(base.join("In/Processing/keep.pdf"))).is_err());
        // a chosen folder that is not there now is said to be that, not "outside"
        let gone = vec![Root { path: base.join("Gone"), only_here: false, within: vec![] }];
        assert!(inside(&gone, &s(base.join("Gone/a.pdf"))).unwrap_err().contains("cannot be reached"));
        let _ = std::fs::remove_dir_all(&base);
    }

    /// Three runners taking the files of one folder at once: each file is taken by exactly one of them, and is where the
    /// one that took it put it (MoveFileEx let two runners both take a file on Windows).
    #[test]
    fn a_file_is_taken_by_one_runner_only() {
        let base = std::env::temp_dir().join(format!("pdfbrick-bricks-race-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&base);
        const FILES: usize = 400;
        for r in 0..3 { std::fs::create_dir_all(base.join(format!("r{r}"))).unwrap(); }
        for i in 0..FILES { std::fs::write(base.join(format!("f{i}.txt")), format!("file {i}")).unwrap(); }
        let base = base.canonicalize().unwrap();
        let took: Vec<Vec<usize>> = std::thread::scope(|s| {
            let runners: Vec<_> = (0..3).map(|r| { let base = &base; s.spawn(move || (0..FILES).filter(|i| rename_new(&base.join(format!("f{i}.txt")), &base.join(format!("r{r}/f{i}.txt"))).is_ok()).collect::<Vec<_>>()) }).collect();
            runners.into_iter().map(|h| h.join().unwrap()).collect()
        });
        assert_eq!(took.iter().map(Vec::len).sum::<usize>(), FILES, "each file taken once");
        for (r, files) in took.iter().enumerate() { for i in files { assert!(base.join(format!("r{r}/f{i}.txt")).is_file(), "f{i} is where runner {r} put it"); } }
        /* a folder is taken the same way (a stopped run's folder), and a name that is there is never replaced */
        std::fs::create_dir(base.join("run-1")).unwrap();
        assert!(rename_new(&base.join("run-1"), &base.join("run-1~a")).is_ok() && base.join("run-1~a").is_dir());
        std::fs::write(base.join("x.txt"), b"x").unwrap();
        std::fs::write(base.join("y.txt"), b"y").unwrap();
        assert!(rename_new(&base.join("x.txt"), &base.join("y.txt")).is_err());
        assert_eq!(std::fs::read(base.join("y.txt")).unwrap(), b"y");
        let _ = std::fs::remove_dir_all(&base);
    }

    #[cfg(unix)]
    #[test]
    fn a_chosen_folder_is_the_same_however_it_is_spelled() {
        let base = std::env::temp_dir().join(format!("pdfbrick-bricks-spell-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&base);
        std::fs::create_dir_all(base.join("In")).unwrap();
        let base = base.canonicalize().unwrap();
        std::os::unix::fs::symlink(base.join("In"), base.join("Picked")).unwrap();
        std::fs::write(base.join("In/a.pdf"), b"1").unwrap();
        let roots = vec![Root { path: base.join("Picked"), only_here: false, within: vec![] }];
        let s = |p: PathBuf| p.to_string_lossy().to_string();
        /* the folder chosen through a link, asked for by where it leads: the same folder */
        assert_eq!(inside(&roots, &s(base.join("In/a.pdf"))).unwrap(), base.join("In/a.pdf"));
        assert_eq!(inside(&roots, &s(base.join("Picked/a.pdf"))).unwrap(), base.join("In/a.pdf"));
        /* and still never removed or written over itself, in either spelling */
        assert!(op(&roots, "remove", &s(base.join("In")), None).unwrap_err().contains("never moved"));
        assert!(op(&roots, "remove", &s(base.join("Picked")), None).unwrap_err().contains("never moved"));
        assert!(base.join("In/a.pdf").is_file());
        let _ = std::fs::remove_dir_all(&base);
    }

    /// The folder window gives \\?\C:\…; a command line gives C:\…: both are the same folder.
    #[cfg(windows)]
    #[test]
    fn windows_spellings_and_junctions() {
        let base = std::env::temp_dir().join(format!("pdfbrick-bricks-win-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&base);
        for d in ["In", "Other"] { std::fs::create_dir_all(base.join(d)).unwrap(); }
        std::fs::write(base.join(r"In\a.pdf"), b"1").unwrap();
        std::fs::write(base.join(r"Other\secret.pdf"), b"2").unwrap();
        let long = base.canonicalize().unwrap();
        let s = |p: &Path| p.to_string_lossy().to_string();
        let short = PathBuf::from(s(&long).strip_prefix(r"\\?\").expect("a resolved path has the prefix"));
        assert_eq!(parts(&long), parts(&short));
        assert_eq!(parts(Path::new(r"\\?\UNC\server\share\In")), parts(Path::new(r"\\server\share\In")));
        for root in [&long, &short] {
            let roots = vec![Root { path: root.join("In"), only_here: false, within: vec![] }];
            for p in [short.join(r"In\a.pdf"), long.join(r"In\a.pdf"), short.join(r"IN\A.pdf")] { assert_eq!(read(&roots, &s(&p), None).unwrap(), b"1", "{p:?} in {root:?}"); }
        }
        // a junction inside the folder, to another folder or to one of its own, is never gone through
        let roots = vec![Root { path: base.join("In"), only_here: false, within: vec![] }];
        std::fs::create_dir(base.join(r"In\Real")).unwrap();
        for (link, to) in [(r"In\Done", "Other"), (r"In\Review", r"In\Real")] {
            assert!(std::process::Command::new("cmd").args(["/c", "mklink", "/J"]).arg(base.join(link)).arg(base.join(to)).output().unwrap().status.success());
            assert!(inside(&roots, &s(&base.join(link).join("secret.pdf"))).unwrap_err().contains("is a link"), "{link}");
            assert_eq!(op(&roots, "isLink", &s(&base.join(link)), None).unwrap(), true);
            let _ = std::fs::remove_dir(base.join(link));
        }
        let _ = std::fs::remove_dir_all(&base);
    }
}
