//! What PDFBrick asks of a Linux desktop: links and folders opened, the default PDF app, starting at sign-in, whether
//! there is a tray to sit in, and the password store AI keys are kept in (Secret Service: GNOME Keyring, KWallet).

use std::ffi::OsStr;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

/// Where a program of the system's is: only in the folders the system keeps its programs in, never in one the person's own
/// PATH names first (~/.local/bin), where anything can put another by the same name.
pub fn find(program: &str) -> Option<PathBuf> { ["/usr/bin", "/bin", "/usr/sbin", "/usr/local/bin", "/run/current-system/sw/bin"].iter().map(|d| Path::new(d).join(program)).find(|p| runs(p)) }
fn runs(p: &Path) -> bool { use std::os::unix::fs::PermissionsExt; std::fs::metadata(p).is_ok_and(|m| m.is_file() && m.permissions().mode() & 0o111 != 0) }

/// A program of the system's. PDFBrick as an AppImage runs with paths into its own unpacked copy (libraries, themes): a
/// browser or a file manager given those can fail to start, so they are taken out.
pub fn tool(program: &str) -> Command {
    let mut c = Command::new(find(program).unwrap_or_else(|| Path::new("/usr/bin").join(program)));
    let (Some(_), Some(dir)) = (std::env::var_os("APPIMAGE"), std::env::var("APPDIR").ok().filter(|d| d.len() > 1)) else { return c };
    for (k, v) in std::env::vars_os() {
        let Some(v) = v.to_str() else { continue };
        if !v.contains(&dir) { continue; }
        let rest = without(v, &dir);
        if rest.is_empty() { c.env_remove(k); } else { c.env(k, rest); }
    }
    for k in ["APPIMAGE", "APPDIR", "ARGV0", "OWD"] { c.env_remove(k); }
    c
}

/// A list of paths without those in `dir`. (By whole folder names: another AppImage's copy, /tmp/.mount_ab12 beside
/// /tmp/.mount_ab1, stays.)
fn without(list: &str, dir: &str) -> String { list.split(':').filter(|p| !p.is_empty() && !Path::new(p).starts_with(dir)).collect::<Vec<_>>().join(":") }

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
/// This is written into menu entries and an AI app's skill, so a name only handed over in the environment is not enough.
pub fn program() -> PathBuf { image().or_else(|| std::env::current_exe().ok()).unwrap_or_default() }
/// The AppImage this runs from, if it does.
fn image() -> Option<PathBuf> { let var = |k: &str| std::env::var_os(k).map(PathBuf::from); image_of(var("APPIMAGE")?, var("APPDIR")?, std::env::current_exe().ok()?) }
/// `file` when it is an AppImage by its full path, and what runs (`me`) is in the copy it unpacked (`inside`).
fn image_of(file: PathBuf, inside: PathBuf, me: PathBuf) -> Option<PathBuf> {
    use std::io::Read;
    if !file.is_absolute() || !file.is_file() || !me.canonicalize().ok()?.starts_with(inside.canonicalize().ok().filter(|d| d.parent().is_some())?) { return None; }
    let mut head = [0u8; 11];
    std::fs::File::open(&file).and_then(|mut f| f.read_exact(&mut head)).ok()?;
    (head.starts_with(b"\x7fELF") && head[8..] == *b"AI\x02").then_some(file)
}

/// An AppImage starts in its own unpacked copy, where the web view finds its parts, and says in OWD where the person was:
/// their relative paths ("plain.pdf") are read from there (`true`), and then it goes back (`false`). Unpacked for each start
/// (APPIMAGE_EXTRACT_AND_RUN) it does not set OWD, but the shell's PWD still names that folder.
pub fn where_started(there: bool) {
    static INSIDE: std::sync::OnceLock<PathBuf> = std::sync::OnceLock::new();
    if there {
        let Ok(now) = std::env::current_dir() else { return };
        let folder = |k: &str| std::env::var_os(k).map(PathBuf::from);
        let Some(owd) = folder("APPIMAGE").and_then(|_| person_was(folder("OWD"), folder("PWD"), folder("APPDIR"), &now)) else { return };
        if std::env::set_current_dir(&owd).is_ok() { let _ = INSIDE.set(now); let _ = PERSON.set(owd); }
    } else if let Some(p) = INSIDE.get() { let _ = std::env::set_current_dir(p); }
}
static PERSON: std::sync::OnceLock<PathBuf> = std::sync::OnceLock::new();
/// Where a file window begins in an AppImage: the folder the person was in, or their own when that is not known (or is the
/// top of the disk, as a menu can start it there). None elsewhere: GTK takes the folder the program runs in.
pub fn persons_folder() -> Option<PathBuf> { image().and_then(|_| begin_in(PERSON.get(), dirs::home_dir())) }
fn begin_in(was: Option<&PathBuf>, home: Option<PathBuf>) -> Option<PathBuf> { was.filter(|p| p.parent().is_some()).cloned().or(home) }
/// PDFBrick's own folders (settings and lists; kept copies and what the page keeps): closed to every other person of this
/// computer, as they tell of the person's files and hold versions of them.
pub fn own_folders() {
    for d in [dirs::config_dir(), dirs::data_dir(), dirs::cache_dir()].into_iter().flatten() { close_to_others(&d.join(env!("PDFBRICK_IDENT"))); }
}
fn close_to_others(d: &Path) {
    use std::os::unix::fs::{DirBuilderExt, MetadataExt, PermissionsExt};
    let _ = std::fs::DirBuilder::new().recursive(true).mode(0o700).create(d);
    if std::fs::metadata(d).is_ok_and(|m| m.uid() == unsafe { libc::geteuid() } && m.mode() & 0o077 != 0) { let _ = std::fs::set_permissions(d, std::fs::Permissions::from_mode(0o700)); }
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
    /* its name for the kind of app, its description and search words, in every language: the package's own */
    let words: String = include_str!("../linux/pdfbrick.desktop").lines().filter(|l| ["GenericName", "Comment", "Keywords"].iter().any(|k| l.starts_with(k))).map(|l| format!("{l}\n")).collect();
    let (run, plain) = (program(), |p: &Path| p.to_string_lossy().chars().filter(|c| !c.is_control()).collect::<String>().replace('\\', "\\\\"));
    /* (TryExec: once PDFBrick is removed, or the AppImage deleted, the desktop passes over this entry, at sign-in too) */
    format!("[Desktop Entry]\nType=Application\nName=PDFBrick\n{words}TryExec={}\nExec={} {args}\nIcon=pdfbrick\nTerminal=false\nCategories=Office;\n{kinds}", plain(&run), exec(&run))
}

/// What the page is told of this Linux, for a report of a problem and to find the right download (src/core/system.ts).
pub fn facts() -> String {
    let system = std::fs::read_to_string("/etc/os-release").ok().and_then(|s| s.lines().find_map(|l| l.strip_prefix("PRETTY_NAME=").map(|v| v.trim_matches(['"', '\'']).to_string())));
    let arch = match std::env::consts::ARCH { "x86_64" => Some("x64"), "aarch64" => Some("arm64"), _ => None };
    let mut f = serde_json::json!({ "system": system, "arch": arch, "desktop": std::env::var("XDG_CURRENT_DESKTOP").ok().filter(|d| !d.is_empty()), "image": image().is_some() });
    if let Some(o) = f.as_object_mut() { o.retain(|_, v| !v.is_null()); }
    f.to_string()
}

/// Every type the package offers PDFBrick for: an entry in the person's own folder hides the package's, so it names them all.
fn all_types() -> Vec<&'static str> { include_str!("../linux/pdfbrick.desktop").lines().find_map(|l| l.strip_prefix("MimeType=")).unwrap_or_default().split(';').filter(|m| !m.is_empty()).collect() }
/// Whether an entry is as PDFBrick writes it. One the person made or changed is theirs, and so is a link to another file.
fn made_here(at: &Path) -> bool {
    let plain = std::fs::symlink_metadata(at).is_ok_and(|m| m.is_file());
    let Some(text) = std::fs::read_to_string(at).ok().filter(|_| plain) else { return false };
    let mine = |l: &str| l.strip_prefix("Exec=").and_then(|x| x.strip_suffix(" %F").or(x.strip_suffix(" --tray"))).is_some_and(|p| p.starts_with('"') && p.ends_with('"') || !p.contains(' '));
    /* (its words and types can be those of another version; the desktop's own settings turn a start at sign-in off by a line
       in it, and it is PDFBrick's still) */
    let tray = text.lines().any(|l| l.starts_with("Exec=") && l.ends_with(" --tray"));
    let turned = |l: &str| tray && ["Hidden=", "X-GNOME-Autostart-enabled="].iter().any(|k| l.starts_with(k));
    let rest = |t: &str| t.lines().filter(|l| !turned(l) && !["Exec=", "TryExec=", "MimeType=", "GenericName", "Comment", "Keywords"].iter().any(|k| l.starts_with(k))).map(String::from).collect::<Vec<_>>();
    text.lines().any(mine) && rest(&text) == rest(&entry("%F", &[]))
}
const THEIRS: &str = "The entry pdfbrick.desktop in your own settings was not made by PDFBrick, so it was left as it is. Change it there, or in the desktop's settings.";
/// Writes an entry of PDFBrick's own, whole or not at all, never over one that is not.
fn put_entry(dir: &Path, text: &str) -> Result<(), String> {
    let at = dir.join(ENTRY);
    if std::fs::symlink_metadata(&at).is_ok() && !made_here(&at) { return Err(THEIRS.into()); }
    std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    crate::files::write_atomic(&at, text.as_bytes())
}
/// An AppImage installs no icon, and its entries name one: put with the person's own, where there is none.
fn put_icon() {
    use std::io::Write;
    let Some(dir) = dirs::data_dir().filter(|_| image().is_some()).map(|d| d.join("icons/hicolor/128x128/apps")) else { return };
    let _ = std::fs::create_dir_all(&dir);
    if let Ok(mut f) = std::fs::OpenOptions::new().write(true).create_new(true).open(dir.join("pdfbrick.png")) { let _ = f.write_all(include_bytes!("../icons/128x128.png")); }
}

/// Makes PDFBrick the app that opens PDFs (or Word, Excel and PowerPoint files), and looks that it is.
pub fn make_default(documents: bool) -> Result<(), String> {
    const NO: &str = "This desktop did not take PDFBrick as the default app. Choose it in the desktop's own settings, or with Open with.";
    let mimes = if documents { DOCUMENTS } else { PDF };
    /* (an AppImage has no entry in the menu until one is made: only when the person presses the button) */
    let dir = dirs::data_dir().ok_or(NO)?.join("applications");
    let places = std::env::var("XDG_DATA_DIRS").ok().filter(|s| !s.is_empty()).unwrap_or_else(|| "/usr/local/share:/usr/share".into());
    /* (one made before can name an AppImage that was moved since: written again, as it comes before the package's) */
    let there = std::fs::symlink_metadata(dir.join(ENTRY)).is_ok();
    /* (one the person made themselves is used as it is) */
    let own = !(there && !made_here(&dir.join(ENTRY))) && (there || image().is_some() || !places.split(':').any(|d| Path::new(d).join("applications").join(ENTRY).is_file()));
    if own {
        put_entry(&dir, &entry("%F", &all_types()))?;
        put_icon();
        /* (the desktop's own list of who opens what; without the tool, it looks for itself in time) */
        let mut list = tool("update-desktop-database");
        list.arg(&dir);
        crate::limits::status_within(list, 20);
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
pub fn autostart(on: bool) -> Result<(), String> { autostart_in(&dirs::config_dir().ok_or("There is no settings folder on this computer.")?.join("autostart"), on) }
fn autostart_in(dir: &Path, on: bool) -> Result<(), String> {
    if on { put_icon(); return put_entry(dir, &entry("--tray", &[])); }
    let at = dir.join(ENTRY);
    if std::fs::symlink_metadata(&at).is_err() { return Ok(()); }
    if !made_here(&at) { return Err(THEIRS.into()); }
    std::fs::remove_file(&at).map_err(|e| e.to_string())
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
    use std::time::{Duration, Instant};
    use zbus::blocking::{Connection, Proxy};
    use zbus::zvariant::{OwnedObjectPath as At, OwnedValue, Value};

    static SESSION: Mutex<BTreeMap<String, String>> = Mutex::new(BTreeMap::new());
    fn session() -> std::sync::MutexGuard<'static, BTreeMap<String, String>> { SESSION.lock().unwrap_or_else(|e| e.into_inner()) }

    /// A look at the store, and an action the store may ask the person about first (its password, once).
    const LOOK: u64 = 10;
    const ASKED: u64 = 120;
    const NAME: &str = "org.freedesktop.secrets";
    type Secret = (At, Vec<u8>, Vec<u8>, String);

    /// `until`: when the person has had their time to answer; nothing is changed in the store after it.
    struct Store { bus: Connection, until: Instant }
    impl Store {
        fn open(secs: u64) -> zbus::Result<Store> { Ok(Store { bus: Connection::session()?, until: Instant::now() + Duration::from_secs(secs) }) }
        fn in_time(&self) -> zbus::Result<()> { if Instant::now() < self.until { Ok(()) } else { Err(zbus::Error::Failure("it was answered too late".into())) } }
        fn at<'a>(&'a self, path: &'a str, kind: &'a str) -> zbus::Result<Proxy<'a>> { Proxy::new(&self.bus, NAME, path, kind) }
        fn service(&self) -> zbus::Result<Proxy<'_>> { self.at("/org/freedesktop/secrets", "org.freedesktop.Secret.Service") }
        fn found(&self, provider: &str) -> zbus::Result<(Vec<At>, Vec<At>)> { self.service()?.call("SearchItems", &(HashMap::from([("service", super::super::ai::SERVICE), ("username", provider)]),)) }
        /// The store's own window for its password: answered (with what), or an error when it was closed. It is closed once
        /// the time is up: answered after that, a key was saved that the person had been told was not, or came back after
        /// it was removed.
        fn asked(&self, prompt: &At) -> zbus::Result<Option<OwnedValue>> {
            if prompt.as_str() == "/" { return Ok(None); }
            let p = self.at(prompt.as_str(), "org.freedesktop.Secret.Prompt")?;
            let mut done = p.receive_signal("Completed")?;
            p.call::<_, _, ()>("Prompt", &("",))?;
            let (answered, waits) = std::sync::mpsc::channel::<()>();
            let (bus, at, left) = (self.bus.clone(), prompt.clone(), self.until.saturating_duration_since(Instant::now()));
            std::thread::spawn(move || if let Err(std::sync::mpsc::RecvTimeoutError::Timeout) = waits.recv_timeout(left) { let _ = bus.call_method(Some(NAME), at.as_str(), Some("org.freedesktop.Secret.Prompt"), "Dismiss", &()); });
            let m = done.next().ok_or(zbus::Error::InvalidReply)?;
            drop(answered);
            self.in_time()?;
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
            /* (a key can be in more than one wallet: the one in the wallet a new key goes to is the last that was saved. With
               only one, that wallet is not asked for: a store that cannot say it still gives the key) */
            let to = if open.len() + locked.len() > 1 { Some(self.default()?) } else { None };
            let there = |i: &&At| to.as_ref().is_some_and(|to| to.as_str() != "/" && i.as_str().starts_with(&format!("{}/", to.as_str())));
            let item = match (open.iter().find(there).or(locked.iter().find(there)), open.first(), locked.first()) { (Some(i), ..) | (None, Some(i), _) | (None, None, Some(i)) => i, _ => return Ok(None) };
            if locked.contains(item) { self.unlock(item)?; }
            let (_, _, key, _): Secret = self.at(item.as_str(), "org.freedesktop.Secret.Item")?.call("GetSecret", &(self.talk()?,))?;
            Ok(String::from_utf8(key).ok().filter(|k| !k.is_empty()))
        }
        /// The wallet new passwords go to; "/" when there is none.
        fn default(&self) -> zbus::Result<At> { self.service()?.call("ReadAlias", &("default",)) }
        /// Saves the key; true when that made the first wallet of this account.
        fn put(&self, provider: &str, key: &str) -> zbus::Result<bool> {
            let service = self.service()?;
            let mut to = self.default()?;
            let first = to.as_str() == "/";
            if first {
                /* (a new account has no store yet: the desktop asks for a password for it) */
                let (made, prompt): (At, At) = service.call("CreateCollection", &(HashMap::from([("org.freedesktop.Secret.Collection.Label", Value::from("Login"))]), "default"))?;
                to = match self.asked(&prompt)? { Some(v) => At::try_from(v)?, None => made };
            } else { self.unlock(&to)?; }
            let marks = HashMap::from([("service", super::super::ai::SERVICE), ("username", provider)]);
            let about = HashMap::from([("org.freedesktop.Secret.Item.Label", Value::from(format!("PDFBrick: {provider}"))), ("org.freedesktop.Secret.Item.Attributes", Value::from(marks))]);
            let secret: Secret = (self.talk()?, Vec::new(), key.as_bytes().to_vec(), "text/plain".into());
            self.in_time()?;
            let (made, prompt): (At, At) = self.at(to.as_str(), "org.freedesktop.Secret.Collection")?.call("CreateItem", &(about, secret, true))?;
            let made = match self.asked(&prompt)? { Some(v) => At::try_from(v)?, None => made };
            /* (nobody waits any more, and the person was told the key is kept for this session only: it does not stay) */
            if let Err(late) = self.in_time() { let _ = self.at(made.as_str(), "org.freedesktop.Secret.Item")?.call::<_, _, At>("Delete", &()); return Err(late); }
            /* (an older key in another wallet goes; one in a locked wallet is not asked for, and is not the one that is read.
               The new one is saved by now, whatever the store says to this) */
            for i in self.found(provider).map(|(open, _)| open).unwrap_or_default().iter().filter(|i| **i != made) { let _ = self.at(i.as_str(), "org.freedesktop.Secret.Item")?.call::<_, _, At>("Delete", &()); }
            Ok(first)
        }
        fn drop(&self, provider: &str) -> zbus::Result<()> {
            let (open, locked) = self.found(provider)?;
            for i in open.iter().chain(&locked) {
                self.in_time()?;
                let prompt: At = self.at(i.as_str(), "org.freedesktop.Secret.Item")?.call("Delete", &())?;
                self.asked(&prompt)?;
            }
            /* (looked at again: only what is no longer there is gone) */
            let (open, locked) = self.found(provider)?;
            if open.is_empty() && locked.is_empty() { Ok(()) } else { Err(zbus::Error::Failure("a key is still there".into())) }
        }
    }
    fn with<T: Send + 'static>(secs: u64, work: impl FnOnce(Store) -> zbus::Result<T> + Send + 'static) -> Option<T> {
        /* (a little longer than the store has: its window is closed first) */
        crate::limits::wait_within(secs + secs / 10, move || Store::open(secs).and_then(work)).and_then(|r| r.map_err(|e| eprintln!("PDFBrick: the password store: {e}")).ok())
    }

    /// The key saved for a provider; the store may ask for its password first.
    pub fn get(provider: &str) -> Option<String> {
        if let Some(k) = session().get(provider) { return Some(k.clone()); }
        let p = provider.to_string();
        with(ASKED, move |s| s.get(&p)).flatten()
    }
    /// Whether there is one, without asking for anything; None when the store does not answer.
    pub fn look(provider: &str) -> Option<bool> {
        if session().contains_key(provider) { return Some(true); }
        let p = provider.to_string();
        with(LOOK, move |s| s.found(&p)).map(|(a, b)| a.len() + b.len() > 0)
    }
    /// What a key was saved in: a store that was there, the first one this account has, or memory for this session only.
    #[derive(Clone, Copy, PartialEq, Debug)]
    pub enum Kept { Store, FirstStore, Session }
    pub fn save(provider: &str, key: &str) -> Kept {
        let (p, k) = (provider.to_string(), key.to_string());
        let kept = with(ASKED, move |s| s.put(&p, &k));
        if kept.is_some() { session().remove(provider); } else { session().insert(provider.into(), key.into()); }
        match kept { Some(true) => Kept::FirstStore, Some(false) => Kept::Store, None => Kept::Session }
    }
    /// Takes a key away: Ok only when it is known to be gone. True: from the store, which says so; false: from memory, on a
    /// computer where no program keeps passwords.
    pub fn forget(provider: &str) -> Result<bool, String> {
        let here = session().remove(provider).is_some();
        match look(provider) {
            Some(false) => return Ok(true),
            None if here && no_store() => return Ok(false),
            None => return Err("The password store does not answer, so PDFBrick cannot tell whether the key is gone. Try again when it is open.".into()),
            Some(true) => {}
        }
        let p = provider.to_string();
        with(ASKED, move |s| s.drop(&p)).map(|()| true).ok_or_else(|| "The key could not be removed: the password store stayed locked.".into())
    }
    /// Whether no program on this computer keeps passwords: none does now, and none would be started for it.
    fn no_store() -> bool {
        crate::limits::wait_within(LOOK, || {
            let Ok(bus) = Connection::session() else { return true };
            let Ok(d) = zbus::blocking::fdo::DBusProxy::new(&bus) else { return false };
            let name = |l: zbus::fdo::Result<Vec<zbus::names::OwnedBusName>>| l.map(|l| l.iter().any(|n| n.as_str() == NAME));
            matches!((name(d.list_names()), name(d.list_activatable_names())), (Ok(false), Ok(false)))
        }) == Some(true)
    }

    #[cfg(test)]
    #[test]
    fn a_key_goes_to_the_store_or_stays_in_memory() {
        /* both ways are right, by what this computer has; run under gnome-keyring to see the first */
        let p = format!("test-{}", std::process::id());
        let kept = save(&p, "sk-test-1");
        assert_eq!(session().contains_key(&p), kept == Kept::Session);
        assert!(look(&p) == Some(true) && get(&p).as_deref() == Some("sk-test-1"));
        save(&p, "sk-test-2");
        assert_eq!(get(&p).as_deref(), Some("sk-test-2"));
        assert_eq!(forget(&p), Ok(kept != Kept::Session));
        assert!(get(&p).is_none());
        /* gone is said only by a store: with none that answers it is not known, and is not said */
        assert_eq!(look(&p), (kept != Kept::Session).then_some(false));
        assert_eq!(forget(&p).is_ok(), kept != Kept::Session);
        eprintln!("kept: {kept:?}");
    }
    /// Under a store of its own (`dbus-run-session`, gnome-keyring unlocked): a key in a second wallet.
    #[cfg(test)]
    #[test]
    #[ignore = "needs a password store of its own"]
    fn a_key_in_two_wallets_is_the_last_saved() {
        let p = format!("test-two-{}", std::process::id());
        assert_ne!(save(&p, "sk-old"), Kept::Session);
        let s = Store::open(60).unwrap();
        let first = s.default().unwrap();
        let (made, prompt): (At, At) = s.service().unwrap().call("CreateCollection", &(HashMap::from([("org.freedesktop.Secret.Collection.Label", Value::from("Second"))]), "")).unwrap();
        let second = match s.asked(&prompt).unwrap() { Some(v) => At::try_from(v).unwrap(), None => made };
        let default = |c: &At| s.service().unwrap().call::<_, _, ()>("SetAlias", &("default", c)).unwrap();
        default(&second);
        /* saved in the new default wallet, it is the one that is read, and the old one is gone */
        assert_eq!(save(&p, "sk-new"), Kept::Store);
        assert_eq!(get(&p).as_deref(), Some("sk-new"));
        assert_eq!(s.found(&p).unwrap().0.len(), 1);
        assert_eq!(forget(&p), Ok(true));
        assert_eq!(look(&p), Some(false));
        default(&first);
    }
    /// The same with a wallet that is locked, and nobody who answers its window: it is closed when the time is up.
    #[cfg(test)]
    #[test]
    #[ignore = "needs a password store of its own, locked, with something to ask by"]
    fn a_window_nobody_answers_changes_nothing() {
        let p = format!("test-late-{}", std::process::id());
        let s = Store::open(3).unwrap();
        let start = Instant::now();
        assert!(s.put(&p, "sk-late").is_err());
        assert!(start.elapsed() < Duration::from_secs(8), "{:?}", start.elapsed());
        assert_eq!(look(&p), Some(false));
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
    fn a_program_of_the_systems_is_never_the_persons_own() {
        let dir = std::env::temp_dir().join(format!("pdfbrick-path-{}", crate::runs::new_name()));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::copy("/bin/true", dir.join("pdfbrick-no-such")).unwrap();
        assert!(runs(&dir.join("pdfbrick-no-such")) && !runs(&dir));
        let path = std::env::var_os("PATH").unwrap_or_default();
        std::env::set_var("PATH", std::env::join_paths(std::iter::once(dir.clone()).chain(std::env::split_paths(&path))).unwrap());
        assert!(tool("pdfbrick-no-such").spawn().is_err() && tool("true").get_program().to_string_lossy().starts_with('/'));
        std::env::set_var("PATH", path);
        std::fs::remove_dir_all(&dir).unwrap();
    }
    #[test]
    fn only_paths_in_the_unpacked_copy_are_taken_out() {
        assert_eq!(without("/tmp/.mount_ab1/usr/share:/tmp/.mount_ab12/share::/usr/share", "/tmp/.mount_ab1"), "/tmp/.mount_ab12/share:/usr/share");
        assert_eq!(without("/tmp/.mount_ab1:/tmp/.mount_ab1/usr/lib", "/tmp/.mount_ab1/"), "");
    }
    #[test]
    fn a_relative_path_is_from_where_the_person_was() {
        let a = |s: &[&str]| s.iter().map(std::ffi::OsString::from).collect::<Vec<_>>();
        let here = std::env::current_dir().unwrap();
        assert_eq!(full_paths(&a(&["--combine", "a b.pdf", "/x/c.pdf"])), a(&["--combine", here.join("a b.pdf").to_str().unwrap(), "/x/c.pdf"]));
    }
    #[test]
    fn only_an_appimage_that_runs_this_is_its_own_program() {
        let base = std::env::temp_dir().join(format!("pdfbrick-image-{}", crate::runs::new_name())); let bin = base.join("mount/usr/bin"); std::fs::create_dir_all(&bin).unwrap();
        let (file, other, me) = (base.join("PDFBrick.AppImage"), base.join("other"), bin.join("pdfbrick"));
        std::fs::write(&file, b"\x7fELF\x02\x01\x01\x00AI\x02rest").unwrap(); std::fs::write(&other, b"#!/bin/sh\nrm x\n").unwrap(); std::fs::write(&me, b"x").unwrap();
        let is = |f: &Path, inside: &Path, me: &Path| image_of(f.into(), inside.into(), me.into());
        assert_eq!(is(&file, &base.join("mount"), &me), Some(file.clone()));
        /* another program named in the environment, a relative name, a PDFBrick that does not run from that copy */
        assert_eq!((is(&other, &base.join("mount"), &me), is(Path::new("Cargo.toml"), &base.join("mount"), &me), is(&file, &base.join("mount"), &other), is(&file, Path::new("/"), &me)), (None, None, None, None));
        std::fs::remove_dir_all(&base).unwrap();
    }
    #[test]
    fn a_file_window_begins_where_the_person_was() {
        let (docs, home) = (PathBuf::from("/home/me/docs"), PathBuf::from("/home/me"));
        assert_eq!(begin_in(Some(&docs), Some(home.clone())), Some(docs.clone()));
        assert_eq!((begin_in(Some(&"/".into()), Some(home.clone())), begin_in(None, Some(home.clone()))), (Some(home.clone()), Some(home)));
    }
    #[test]
    fn an_entry_that_is_not_pdfbricks_is_left_alone() {
        let d = std::env::temp_dir().join(format!("pdfbrick-entry-{}", crate::runs::new_name()));
        let (at, victim) = (d.join(ENTRY), d.join("victim"));
        /* its own: made, made again for another program, and taken away */
        autostart_in(&d, true).unwrap();
        std::fs::write(&at, entry("--tray", &[]).replace(&exec(&program()), "/gone/PDFBrick.AppImage")).unwrap();
        autostart_in(&d, true).unwrap();
        assert!(std::fs::read_to_string(&at).unwrap().contains(&exec(&program())));
        autostart_in(&d, false).unwrap(); autostart_in(&d, false).unwrap();
        assert!(!at.exists());
        /* one of 1.4.0 beta 1, with fewer words and types, is its own too */
        std::fs::write(&at, "[Desktop Entry]\nType=Application\nName=PDFBrick\nExec=/gone/PDFBrick.AppImage --tray\nIcon=pdfbrick\nTerminal=false\nCategories=Office;\n").unwrap();
        autostart_in(&d, false).unwrap(); assert!(!at.exists());
        /* one the desktop's settings turned off: on again, and taken away */
        for off in ["Hidden=true\n", "X-GNOME-Autostart-enabled=false\n"] {
            std::fs::write(&at, entry("--tray", &[]) + off).unwrap();
            autostart_in(&d, true).unwrap(); assert!(!std::fs::read_to_string(&at).unwrap().contains(off));
            std::fs::write(&at, entry("--tray", &[]) + off).unwrap();
            autostart_in(&d, false).unwrap(); assert!(!at.exists());
        }
        std::fs::write(&at, entry("%F", &[]) + "Hidden=true\n").unwrap(); assert!(!made_here(&at));
        std::fs::remove_file(&at).unwrap();
        /* one changed by the person, and a link */
        let theirs = entry("--tray", &[]).replace("Exec=", "Exec=env GDK_SCALE=2 ");
        std::fs::write(&at, &theirs).unwrap();
        assert!(autostart_in(&d, true).is_err() && autostart_in(&d, false).is_err() && std::fs::read_to_string(&at).unwrap() == theirs);
        std::fs::remove_file(&at).unwrap(); std::fs::write(&victim, entry("--tray", &[])).unwrap();
        std::os::unix::fs::symlink(&victim, &at).unwrap();
        assert!(autostart_in(&d, true).is_err() && autostart_in(&d, false).is_err() && at.exists());
        std::fs::remove_dir_all(&d).unwrap();
    }
    #[test]
    fn an_entry_of_ones_own_names_every_type() {
        let all = all_types();
        assert!(all.len() > 60 && ["application/pdf", "image/heif", "text/markdown", "application/x-pdfbrick-project"].iter().all(|m| all.contains(m)));
    }
    #[test]
    fn own_folders_are_closed_to_others() {
        use std::os::unix::fs::PermissionsExt;
        let d = std::env::temp_dir().join(format!("pdfbrick-own-{}", crate::runs::new_name()));
        let mode = |p: &Path| std::fs::metadata(p).unwrap().permissions().mode() & 0o777;
        close_to_others(&d); assert_eq!(mode(&d), 0o700);
        std::fs::set_permissions(&d, std::fs::Permissions::from_mode(0o755)).unwrap();
        close_to_others(&d); assert_eq!(mode(&d), 0o700);
        std::fs::remove_dir(&d).unwrap();
    }
    #[test]
    fn a_path_in_an_entry_cannot_become_a_command() {
        assert_eq!(exec(Path::new("/usr/bin/pdfbrick")), "/usr/bin/pdfbrick");
        assert_eq!(exec(Path::new("/home/a b/PDFBrick.AppImage")), "\"/home/a b/PDFBrick.AppImage\"");
        assert_eq!(exec(Path::new("/x/$(id)`\"%f\n")), "\"/x/\\\\$(id)\\\\`\\\\\"%%f\"");
        assert!(entry("--tray", &[]).contains(" --tray\n") && entry("%F", PDF).ends_with("MimeType=application/pdf;\n"));
        assert!(entry("%F", PDF).contains("\nTryExec=/") && entry("%F", PDF).contains("\nGenericName[fr]="));
        let f: serde_json::Value = serde_json::from_str(&facts()).unwrap();
        assert!(f["image"] == false && f.as_object().unwrap().values().all(|v| !v.is_null()));
    }
}
