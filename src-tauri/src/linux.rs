//! What PDFBrick asks of a Linux desktop: links and folders opened, the default PDF app, starting at sign-in, whether
//! there is a tray to sit in, and the password store AI keys are kept in (Secret Service: GNOME Keyring, KWallet).

use std::ffi::OsStr;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

/// A program of the system's. PDFBrick as an AppImage runs with paths into its own unpacked copy (libraries, themes): a
/// browser or a file manager given those can fail to start, so they are taken out.
pub fn tool(program: impl AsRef<OsStr>) -> Command {
    let mut c = Command::new(program);
    let (Some(_), Some(dir)) = (std::env::var_os("APPIMAGE"), std::env::var("APPDIR").ok().filter(|d| d.len() > 1)) else { return c };
    for (k, v) in std::env::vars_os() {
        let Some(v) = v.to_str() else { continue };
        if !v.contains(&dir) { continue; }
        let rest: Vec<&str> = v.split(':').filter(|p| !p.is_empty() && !p.starts_with(&dir)).collect();
        if rest.is_empty() { c.env_remove(k); } else { c.env(k, rest.join(":")); }
    }
    for k in ["APPIMAGE", "APPDIR", "ARGV0", "OWD"] { c.env_remove(k); }
    c
}

/// Opens an address, a file or a folder (a full path) with the program the person has for it. A desktop with none says
/// so within a moment; one that answers later is not waited for, nor stopped: it can be the browser itself.
pub fn open(what: impl AsRef<OsStr>) -> std::io::Result<()> {
    let mut child = tool("xdg-open").arg(what).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).spawn()?;
    let start = Instant::now();
    while start.elapsed() < Duration::from_millis(400) {
        match child.try_wait()? {
            Some(s) if s.success() => return Ok(()),
            Some(_) => return Err(std::io::Error::other("no program on this computer opens it")),
            None => std::thread::sleep(Duration::from_millis(20)),
        }
    }
    std::thread::spawn(move || child.wait());
    Ok(())
}

/// Shows a file picked out in its folder; a file manager that cannot do that opens the folder.
pub fn show(file: &Path) -> std::io::Result<()> {
    if file.is_dir() { return open(file); }
    let url = url::Url::from_file_path(file).map(|u| u.to_string()).unwrap_or_default();
    let shown = crate::limits::wait_within(5, move || {
        let bus = zbus::blocking::Connection::session().ok()?;
        bus.call_method(Some("org.freedesktop.FileManager1"), "/org/freedesktop/FileManager1", Some("org.freedesktop.FileManager1"), "ShowItems", &(vec![url], "")).ok()
    });
    if shown.flatten().is_some() { return Ok(()); }
    open(file.parent().unwrap_or(file))
}

/// How other programs start PDFBrick: an AppImage by its own file, as what runs is a copy unpacked for this start only.
pub fn program() -> PathBuf { std::env::var_os("APPIMAGE").map(PathBuf::from).filter(|p| p.is_file()).or_else(|| std::env::current_exe().ok()).unwrap_or_default() }

/// An AppImage starts in its own unpacked copy, where the web view finds its parts, and says in OWD where the person was:
/// their relative paths ("plain.pdf") are read from there (`true`), and then it goes back (`false`). Unpacked for each start
/// (APPIMAGE_EXTRACT_AND_RUN) it does not set OWD, but the shell's PWD still names that folder.
pub fn where_started(there: bool) {
    static INSIDE: std::sync::OnceLock<PathBuf> = std::sync::OnceLock::new();
    if there {
        let Ok(now) = std::env::current_dir() else { return };
        let folder = |k: &str| std::env::var_os(k).map(PathBuf::from);
        let Some(owd) = folder("APPIMAGE").and_then(|_| person_was(folder("OWD"), folder("PWD"), folder("APPDIR"), &now)) else { return };
        if std::env::set_current_dir(owd).is_ok() { let _ = INSIDE.set(now); }
    } else if let Some(p) = INSIDE.get() { let _ = std::env::set_current_dir(p); }
}
fn person_was(owd: Option<PathBuf>, pwd: Option<PathBuf>, inside: Option<PathBuf>, now: &Path) -> Option<PathBuf> {
    let real = |p: Option<PathBuf>| p.filter(|p| p.is_absolute() && p.is_dir()).and_then(|p| p.canonicalize().ok());
    let now = now.canonicalize().ok()?;
    real(owd).or_else(|| real(pwd).filter(|p| *p != now && real(inside).is_some_and(|i| now.starts_with(i))))
}
/// Starts the app again with its files' paths in full, when some were not: also a second start, which hands the window that
/// is open what it was started with, needs them so. Comes back only when there is nothing to change.
pub fn with_full_paths() {
    use std::os::unix::process::CommandExt;
    if std::env::var_os("APPIMAGE").is_none() { return; }
    let args: Vec<std::ffi::OsString> = std::env::args_os().skip(1).collect();
    let full = full_paths(&args);
    if full == args { return; }
    where_started(false);
    if let Ok(me) = std::env::current_exe() { let e = Command::new(me).args(full).exec(); eprintln!("PDFBrick: {e}"); }
    where_started(true);
}
fn full_paths(args: &[std::ffi::OsString]) -> Vec<std::ffi::OsString> {
    args.iter().map(|a| if a.is_empty() || a.to_string_lossy().starts_with('-') { a.clone() } else { std::path::absolute(a).map(Into::into).unwrap_or_else(|_| a.clone()) }).collect()
}

/// The name of PDFBrick's entry in the applications menu, as the package installs it.
const ENTRY: &str = "pdfbrick.desktop";
const PDF: &[&str] = &["application/pdf"];
const DOCUMENTS: &[&str] = &["application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "application/vnd.openxmlformats-officedocument.presentationml.presentation"];

/// A program's path as an entry's Exec line takes it: in quotes only where it needs them, as xdg-mime does not find a
/// program in quotes and then says another app is the default.
fn exec(p: &Path) -> String {
    let plain = p.to_string_lossy();
    if plain.chars().all(|c| c.is_ascii_alphanumeric() || "/._-+".contains(c)) { return plain.into_owned(); }
    let mut out = String::from("\"");
    for c in p.to_string_lossy().chars() {
        /* (the line is read twice: as a text with \ marks, then as a command) */
        match c { '\\' => out.push_str("\\\\\\\\"), '"' | '`' | '$' => { out.push_str("\\\\"); out.push(c); } '%' => out.push_str("%%"), c if c.is_control() => {} c => out.push(c) }
    }
    out + "\""
}
fn entry(args: &str, mimes: &[&str]) -> String {
    let kinds = if mimes.is_empty() { String::new() } else { format!("MimeType={};\n", mimes.join(";")) };
    format!("[Desktop Entry]\nType=Application\nName=PDFBrick\nExec={} {args}\nIcon=pdfbrick\nTerminal=false\nCategories=Office;\n{kinds}", exec(&program()))
}

/// Makes PDFBrick the app that opens PDFs (or Word, Excel and PowerPoint files), and looks that it is.
pub fn make_default(documents: bool) -> Result<(), String> {
    const NO: &str = "This desktop did not take PDFBrick as the default app. Choose it in the desktop's own settings, or with Open with.";
    let mimes = if documents { DOCUMENTS } else { PDF };
    /* (an AppImage has no entry in the menu until one is made: only when the person presses the button) */
    let home = dirs::data_dir().ok_or(NO)?;
    let places = std::env::var("XDG_DATA_DIRS").ok().filter(|s| !s.is_empty()).unwrap_or_else(|| "/usr/local/share:/usr/share".into());
    let image = std::env::var_os("APPIMAGE").is_some();
    let own = image || !std::iter::once(home.clone()).chain(places.split(':').map(PathBuf::from)).any(|d| d.join("applications").join(ENTRY).is_file());
    if own {
        let dir = home.join("applications");
        std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let all: Vec<&str> = PDF.iter().chain(DOCUMENTS).copied().collect();
        std::fs::write(dir.join(ENTRY), entry("%F", &all)).map_err(|e| e.to_string())?;
    }
    let mut set = tool("xdg-mime");
    set.arg("default").arg(ENTRY).args(mimes);
    if !crate::limits::status_within(set, 20) { return Err(NO.into()); }
    if own && exec(&program()).starts_with('"') { return Ok(()); }
    for m in mimes {
        let mut ask = tool("xdg-mime");
        ask.args(["query", "default", m]);
        let said = crate::limits::output_within(ask, 20).map_err(|_| NO)?;
        if String::from_utf8_lossy(&said.stdout).trim() != ENTRY { return Err(NO.into()); }
    }
    Ok(())
}

/// Starts PDFBrick in the tray at sign-in, or no longer (the person's own autostart folder).
pub fn autostart(on: bool) -> Result<(), String> {
    let dir = dirs::config_dir().ok_or("There is no settings folder on this computer.")?.join("autostart");
    if !on { return match std::fs::remove_file(dir.join(ENTRY)) { Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e.to_string()), _ => Ok(()) }; }
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    std::fs::write(dir.join(ENTRY), entry("--tray", &[])).map_err(|e| e.to_string())
}

/// Whether this desktop shows tray icons: something on it takes them, and the library that makes them is there (asked for
/// one without it, tray-icon ends the app).
pub fn has_tray() -> bool {
    let lib = [c"libayatana-appindicator3.so.1", c"libappindicator3.so.1"].iter().any(|n| !unsafe { libc::dlopen(n.as_ptr(), libc::RTLD_LAZY) }.is_null());
    lib && crate::limits::wait_within(3, || {
        let bus = zbus::blocking::Connection::session().ok()?;
        zbus::blocking::fdo::DBusProxy::new(&bus).ok()?.name_has_owner("org.kde.StatusNotifierWatcher".try_into().ok()?).ok()
    }).flatten() == Some(true)
}

/// AI keys in the desktop's password store. Where there is none (Raspberry Pi OS Lite), or it stays locked, a key is
/// kept in memory until PDFBrick closes, and never written to a file.
pub mod keys {
    use std::collections::{BTreeMap, HashMap};
    use std::sync::Mutex;
    use zbus::blocking::{Connection, Proxy};
    use zbus::zvariant::{OwnedObjectPath as At, OwnedValue, Value};

    static SESSION: Mutex<BTreeMap<String, String>> = Mutex::new(BTreeMap::new());
    fn session() -> std::sync::MutexGuard<'static, BTreeMap<String, String>> { SESSION.lock().unwrap_or_else(|e| e.into_inner()) }

    /// A look at the store, and an action the store may ask the person about first (its password, once).
    const LOOK: u64 = 10;
    const ASKED: u64 = 120;
    const NAME: &str = "org.freedesktop.secrets";
    type Secret = (At, Vec<u8>, Vec<u8>, String);

    struct Store { bus: Connection }
    impl Store {
        fn open() -> zbus::Result<Store> { Ok(Store { bus: Connection::session()? }) }
        fn at<'a>(&'a self, path: &'a str, kind: &'a str) -> zbus::Result<Proxy<'a>> { Proxy::new(&self.bus, NAME, path, kind) }
        fn service(&self) -> zbus::Result<Proxy<'_>> { self.at("/org/freedesktop/secrets", "org.freedesktop.Secret.Service") }
        fn found(&self, provider: &str) -> zbus::Result<(Vec<At>, Vec<At>)> { self.service()?.call("SearchItems", &(HashMap::from([("service", super::super::ai::SERVICE), ("username", provider)]),)) }
        /// The store's own window for its password: answered (with what), or an error when it was closed.
        fn asked(&self, prompt: &At) -> zbus::Result<Option<OwnedValue>> {
            if prompt.as_str() == "/" { return Ok(None); }
            let p = self.at(prompt.as_str(), "org.freedesktop.Secret.Prompt")?;
            let mut done = p.receive_signal("Completed")?;
            p.call::<_, _, ()>("Prompt", &("",))?;
            let m = done.next().ok_or(zbus::Error::InvalidReply)?;
            let (dismissed, result): (bool, OwnedValue) = m.body().deserialize()?;
            if dismissed { Err(zbus::Error::Failure("the password store stayed locked".into())) } else { Ok(Some(result)) }
        }
        fn unlock(&self, what: &At) -> zbus::Result<()> {
            let (_, prompt): (Vec<At>, At) = self.service()?.call("Unlock", &(vec![what],))?;
            self.asked(&prompt).map(|_| ())
        }
        /// A session with the store. "plain": the key goes over the person's own bus, which only their programs can read.
        fn talk(&self) -> zbus::Result<At> { let (_, s): (OwnedValue, At) = self.service()?.call("OpenSession", &("plain", Value::from("")))?; Ok(s) }
        fn get(&self, provider: &str) -> zbus::Result<Option<String>> {
            let (open, locked) = self.found(provider)?;
            let item = match (open.first(), locked.first()) { (Some(i), _) => i, (None, Some(i)) => { self.unlock(i)?; i } _ => return Ok(None) };
            let (_, _, key, _): Secret = self.at(item.as_str(), "org.freedesktop.Secret.Item")?.call("GetSecret", &(self.talk()?,))?;
            Ok(String::from_utf8(key).ok().filter(|k| !k.is_empty()))
        }
        fn put(&self, provider: &str, key: &str) -> zbus::Result<()> {
            let service = self.service()?;
            let mut to: At = service.call("ReadAlias", &("default",))?;
            if to.as_str() == "/" {
                /* (a new account has no store yet: the desktop asks for a password for it) */
                let (made, prompt): (At, At) = service.call("CreateCollection", &(HashMap::from([("org.freedesktop.Secret.Collection.Label", Value::from("Login"))]), "default"))?;
                to = match self.asked(&prompt)? { Some(v) => At::try_from(v)?, None => made };
            } else { self.unlock(&to)?; }
            let marks = HashMap::from([("service", super::super::ai::SERVICE), ("username", provider)]);
            let about = HashMap::from([("org.freedesktop.Secret.Item.Label", Value::from(format!("PDFBrick: {provider}"))), ("org.freedesktop.Secret.Item.Attributes", Value::from(marks))]);
            let secret: Secret = (self.talk()?, Vec::new(), key.as_bytes().to_vec(), "text/plain".into());
            let (_, prompt): (At, At) = self.at(to.as_str(), "org.freedesktop.Secret.Collection")?.call("CreateItem", &(about, secret, true))?;
            self.asked(&prompt).map(|_| ())
        }
        fn drop(&self, provider: &str) -> zbus::Result<()> {
            let (open, locked) = self.found(provider)?;
            for i in open.iter().chain(&locked) {
                let prompt: At = self.at(i.as_str(), "org.freedesktop.Secret.Item")?.call("Delete", &())?;
                self.asked(&prompt)?;
            }
            Ok(())
        }
    }
    fn with<T: Send + 'static>(secs: u64, work: impl FnOnce(Store) -> zbus::Result<T> + Send + 'static) -> Option<T> {
        crate::limits::wait_within(secs, move || Store::open().and_then(work)).and_then(|r| r.map_err(|e| eprintln!("PDFBrick: the password store: {e}")).ok())
    }

    /// The key saved for a provider; the store may ask for its password first.
    pub fn get(provider: &str) -> Option<String> {
        if let Some(k) = session().get(provider) { return Some(k.clone()); }
        let p = provider.to_string();
        with(ASKED, move |s| s.get(&p)).flatten()
    }
    /// Whether there is one, without asking for anything.
    pub fn has(provider: &str) -> bool {
        if session().contains_key(provider) { return true; }
        let p = provider.to_string();
        with(LOOK, move |s| s.found(&p)).is_some_and(|(a, b)| a.len() + b.len() > 0)
    }
    /// Saves a key: true in the password store, false for this session only.
    pub fn save(provider: &str, key: &str) -> bool {
        let (p, k) = (provider.to_string(), key.to_string());
        let kept = with(ASKED, move |s| s.put(&p, &k)).is_some();
        if kept { session().remove(provider); } else { session().insert(provider.into(), key.into()); }
        kept
    }
    pub fn forget(provider: &str) -> Result<(), String> {
        session().remove(provider);
        let p = provider.to_string();
        if !has(provider) || with(ASKED, move |s| s.drop(&p)).is_some() { Ok(()) } else { Err("The key could not be removed: the password store stayed locked.".into()) }
    }

    #[cfg(test)]
    #[test]
    fn a_key_goes_to_the_store_or_stays_in_memory() {
        /* both ways are right, by what this computer has; run under gnome-keyring to see the first */
        let p = format!("test-{}", std::process::id());
        let kept = save(&p, "sk-test-1");
        assert_eq!(session().contains_key(&p), !kept);
        assert!(has(&p) && get(&p).as_deref() == Some("sk-test-1"));
        save(&p, "sk-test-2");
        assert_eq!(get(&p).as_deref(), Some("sk-test-2"));
        forget(&p).unwrap();
        assert!(!has(&p) && get(&p).is_none());
        eprintln!("kept in the password store: {kept}");
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn the_folder_the_person_was_in() {
        let base = std::env::temp_dir().join(format!("pdfbrick-owd-{}", crate::runs::new_name()));
        let at = |n: &str| { let p = base.join(n); std::fs::create_dir_all(&p).unwrap(); p.canonicalize().unwrap() };
        let (docs, other, app, usr) = (at("docs"), at("other"), at("app"), at("app/usr"));
        let was = |owd: Option<&PathBuf>, pwd: Option<&PathBuf>, now: &Path| person_was(owd.cloned(), pwd.cloned(), Some(app.clone()), now);
        assert_eq!(was(Some(&docs), Some(&other), &usr), Some(docs.clone()));
        assert_eq!(was(None, Some(&docs), &usr), Some(docs.clone()));
        assert_eq!(was(Some(&base.join("gone")), Some(&docs), &usr), Some(docs.clone()));
        /* no word of another folder, or this program is not in its unpacked copy: it stays where it is */
        assert_eq!((was(None, Some(&usr), &usr), was(None, Some(&docs), &other), was(None, None, &usr), was(None, Some(&base.join("gone")), &usr)), (None, None, None, None));
        std::fs::remove_dir_all(&base).unwrap();
    }
    #[test]
    fn a_relative_path_is_from_where_the_person_was() {
        let a = |s: &[&str]| s.iter().map(std::ffi::OsString::from).collect::<Vec<_>>();
        let here = std::env::current_dir().unwrap();
        assert_eq!(full_paths(&a(&["--combine", "a b.pdf", "/x/c.pdf"])), a(&["--combine", here.join("a b.pdf").to_str().unwrap(), "/x/c.pdf"]));
    }
    #[test]
    fn a_path_in_an_entry_cannot_become_a_command() {
        assert_eq!(exec(Path::new("/usr/bin/pdfbrick")), "/usr/bin/pdfbrick");
        assert_eq!(exec(Path::new("/home/a b/PDFBrick.AppImage")), "\"/home/a b/PDFBrick.AppImage\"");
        assert_eq!(exec(Path::new("/x/$(id)`\"%f\n")), "\"/x/\\\\$(id)\\\\`\\\\\"%%f\"");
        assert!(entry("--tray", &[]).contains(" --tray\n") && entry("%F", PDF).ends_with("MimeType=application/pdf;\n"));
    }
}
