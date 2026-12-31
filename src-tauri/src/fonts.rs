// Lists the fonts installed on Windows (all users and the current user) and reads one font
// file for embedding into a PDF. Reading C:\Windows\Fonts needs no admin rights.
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use skrifa::raw::{FileRef, FontRef, TableProvider};
use skrifa::raw::tables::os2::SelectionFlags;
use skrifa::MetadataProvider;

#[derive(Serialize, Deserialize, Clone)]
pub struct FontFace {
    family: String,
    path: String,
    bold: bool,
    italic: bool,
    index: u32,
    /// The scripts PDFBrick carries no font for that this face can write, one bit each in SCRIPTS' order, so text in
    /// Chinese or Thai can be given an installed font that has its letters without reading every font file.
    scripts: u32,
}

/// One letter of each script, in the order of src/text/fonts.ts SCRIPT_RANGES: Han, kana, Hangul, Thai, Hebrew, Tamil,
/// Telugu, Kannada, Malayalam, Gujarati, Gurmukhi, Sinhala, Khmer, Lao, Myanmar, Ethiopic, Armenian, Georgian,
/// Tibetan, Mongolian, Cherokee, Yi, Canadian syllabics.
const SCRIPTS: [char; 23] = [
    '\u{4E00}', '\u{3042}', '\u{AC00}', '\u{0E01}', '\u{05D0}', '\u{0B85}', '\u{0C05}', '\u{0C85}', '\u{0D05}',
    '\u{0A85}', '\u{0A05}', '\u{0D85}', '\u{1780}', '\u{0E81}', '\u{1000}', '\u{1200}', '\u{0531}', '\u{10D0}',
    '\u{0F40}', '\u{1820}', '\u{13A0}', '\u{A000}', '\u{1401}',
];

fn scripts_of(face: &FontRef) -> u32 {
    let map = face.charmap();
    SCRIPTS.iter().enumerate().filter(|(_, c)| map.map(**c).is_some()).fold(0, |m, (i, _)| m | (1 << i))
}

/// Bold as the face marks itself (OS/2 fsSelection), not by its weight.
fn is_bold(face: &FontRef) -> bool {
    face.os2().is_ok_and(|t| t.fs_selection().contains(SelectionFlags::BOLD))
}

/// Italic when marked so (OS/2 fsSelection), or when its letters slant (a non-zero italic angle in post).
fn is_italic(face: &FontRef) -> bool {
    face.os2().is_ok_and(|t| t.fs_selection().contains(SelectionFlags::ITALIC))
        || face.post().is_ok_and(|t| t.italic_angle().to_bits() != 0)
}

fn font_dirs() -> Vec<PathBuf> {
    let mut v = Vec::new();
    if let Ok(w) = std::env::var("WINDIR") { v.push(Path::new(&w).join("Fonts")); }
    if let Ok(l) = std::env::var("LOCALAPPDATA") { v.push(Path::new(&l).join("Microsoft").join("Windows").join("Fonts")); }
    if cfg!(target_os = "macos") { v.push("/Library/Fonts".into()); v.push("/System/Library/Fonts".into()); }
    if cfg!(target_os = "linux") { v.push("/usr/share/fonts".into()); v.push("/usr/local/share/fonts".into()); if let Some(h) = dirs::home_dir() { v.push(h.join(".fonts")); } if let Some(d) = dirs::data_dir() { v.push(d.join("fonts")); } }
    v
}

/// No font file is larger (the largest, with every Han letter, are about 120 MB).
const LARGEST: u64 = 256 << 20;

/// A font file, itself or by a link (dotfiles and some packages link theirs in): a plain file, never a pipe or a device,
/// whose reading might not end, and of a size a font has.
fn is_font_file(p: &Path) -> bool { std::fs::metadata(p).is_ok_and(|m| m.is_file() && m.len() <= LARGEST) }

fn walk(dir: &Path, out: &mut Vec<PathBuf>, depth: u8) {
    let Ok(rd) = std::fs::read_dir(dir) else { return };
    for e in rd.flatten() {
        let p = e.path();
        if p.is_dir() {
            /* (a link to a folder that holds it would be walked round and round) */
            let round = e.file_type().is_ok_and(|t| t.is_symlink()) && std::fs::canonicalize(&p).ok().zip(std::fs::canonicalize(dir).ok()).is_none_or(|(to, here)| here.starts_with(to));
            if depth < 3 && !round { walk(&p, out, depth + 1); }
            continue;
        }
        let ext = p.extension().and_then(|s| s.to_str()).unwrap_or("").to_ascii_lowercase();
        if (ext == "ttf" || ext == "otf" || ext == "ttc") && is_font_file(&p) { out.push(p); }
    }
}

fn family_of(face: &FontRef) -> Option<String> {
    let name = face.name().ok()?;
    let data = name.string_data();
    // typographic family (16) first, then family (1); prefer English
    for id in [16u16, 1] {
        let mut any = None;
        for n in name.name_record().iter().filter(|n| n.name_id().to_u16() == id) {
            /* only names written in Unicode (Unicode platform, or Windows symbol/BMP): older Mac encodings are skipped */
            let unicode = n.platform_id() == 0 || (n.platform_id() == 3 && matches!(n.encoding_id(), 0 | 1));
            if !unicode { continue; }
            let Ok(text) = n.string(data) else { continue };
            let s = text.to_string();
            if n.language_id() == 0x0409 { return Some(s); }
            any.get_or_insert(s);
        }
        if any.is_some() { return any; }
    }
    None
}

/// async: it reads installed font files, which on the window's thread froze the window for seconds.
#[tauri::command]
pub async fn list_system_fonts(app: tauri::AppHandle) -> Vec<FontFace> {
    use tauri::Manager;
    let store = app.path().app_cache_dir().ok().map(|d| d.join("font-list.json"));
    crate::files::off_thread(move || Ok(system_fonts(store.as_deref()))).await.unwrap_or_default()
}

/// What one font file was found to hold, kept with its size and time so it is not read again while they stay the same.
#[derive(Serialize, Deserialize)]
struct Known { path: String, len: u64, modified: u128, faces: Vec<FontFace> }

/// The installed fonts. Every font file was read whole at each start (hundreds of files, often 500 MB and more, read
/// for their names): now a file is read only when it is new or its size or time changed since the list kept in
/// `store`; the others are only looked at. The list is also kept for the rest of the run.
fn system_fonts(store: Option<&Path>) -> Vec<FontFace> {
    static RUN: std::sync::Mutex<Option<Vec<FontFace>>> = std::sync::Mutex::new(None);
    if let Some(v) = RUN.lock().unwrap_or_else(|e| e.into_inner()).as_ref() { return v.clone(); }
    let out = scan(store).0;
    *RUN.lock().unwrap_or_else(|e| e.into_inner()) = Some(out.clone());
    out
}
/// The fonts, with the kept list in `store` brought up to date; also how many files had to be read.
fn scan(store: Option<&Path>) -> (Vec<FontFace>, usize) {
    let kept: Vec<Known> = store.and_then(|s| std::fs::read(s).ok()).and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default();
    let mut by_path: std::collections::HashMap<String, Known> = kept.into_iter().map(|k| (k.path.clone(), k)).collect();
    let mut files = Vec::new();
    for d in font_dirs() { walk(&d, &mut files, 0); }
    let (mut now, mut read) = (Vec::new(), 0);
    for p in files {
        let key = p.to_string_lossy().into_owned();
        let Ok(m) = std::fs::metadata(&p) else { continue };
        let modified = m.modified().ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map_or(0, |d| d.as_nanos());
        if let Some(k) = by_path.remove(&key).filter(|k| k.len == m.len() && k.modified == modified) { now.push(k); continue; }
        read += 1;
        now.push(Known { faces: faces_in(&p), path: key, len: m.len(), modified });
    }
    /* (a font taken away since is dropped from the kept list too) */
    if (read > 0 || !by_path.is_empty()) && store.is_some() {
        if let (Some(s), Ok(json)) = (store, serde_json::to_vec(&now)) {
            if let Some(d) = s.parent() { let _ = std::fs::create_dir_all(d); }
            let _ = crate::files::write_atomic(s, &json);
        }
    }
    let mut out: Vec<FontFace> = now.into_iter().flat_map(|k| k.faces).collect();
    out.sort_by_key(|f| f.family.to_lowercase());
    (out, read)
}

/// The faces in one font file (a .ttc holds several).
fn faces_in(p: &Path) -> Vec<FontFace> {
    let Ok(data) = std::fs::read(p) else { return Vec::new() };
    let n = match FileRef::new(&data) { Ok(FileRef::Collection(c)) => c.len(), _ => 1 };
    let mut out = Vec::new();
    for i in 0..n {
        let Ok(face) = FontRef::from_index(&data, i) else { continue };
        let Some(family) = family_of(&face) else { continue };
        if family.starts_with('.') { continue; }
        out.push(FontFace { family, path: p.to_string_lossy().into(), bold: is_bold(&face), italic: is_italic(&face), index: i, scripts: scripts_of(&face) });
    }
    out
}

/// A font in one of the font folders, as the list names it (a link there leads to the font it stands for) or as the disk
/// does; None for anything else, a file there that is no font too.
fn installed(dirs: &[PathBuf], path: &Path) -> Option<Vec<u8>> {
    let real = std::fs::canonicalize(path).ok()?;
    let plain = !path.components().any(|c| matches!(c, std::path::Component::ParentDir));
    if !dirs.iter().any(|d| (plain && path.starts_with(d)) || std::fs::canonicalize(d).is_ok_and(|d| real.starts_with(d))) || !is_font_file(&real) { return None; }
    std::fs::read(&real).ok().filter(|b| FileRef::new(b).is_ok())
}
/// Reads one font file. Only fonts inside the system font folders can be read.
#[tauri::command]
pub async fn read_font(path: String) -> Result<tauri::ipc::Response, String> {
    crate::files::off_thread(move || {
        /* one answer whether the path is missing or outside the font folders, so this never tells the page which files exist */
        const NO: &str = "Only installed fonts can be read.";
        if crate::paths::network(&path) { return Err(NO.into()); }
        installed(&font_dirs(), Path::new(&path)).map(tauri::ipc::Response::new).ok_or_else(|| NO.to_string())
    }).await
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_files_in_the_font_folders_are_read() {
        let read = |p: String| tauri::async_runtime::block_on(read_font(p));
        let dir = std::env::temp_dir().join(format!("pdfbrick-font-test-{}", crate::runs::new_name()));
        std::fs::create_dir_all(&dir).unwrap();
        let mine = dir.join("mine.ttf");
        std::fs::write(&mine, b"not a font").unwrap();
        /* one answer for a file outside the folders, a missing one, and a way out of a font folder by ".." */
        for p in [mine.to_string_lossy().into_owned(), dir.join("gone.ttf").to_string_lossy().into_owned(), String::new()] {
            assert_eq!(read(p).err().as_deref(), Some("Only installed fonts can be read."));
        }
        if let Some(fonts) = font_dirs().into_iter().find(|d| d.is_dir()) {
            let out = fonts.join("..").join("..").join(mine.strip_prefix(mine.ancestors().last().unwrap()).unwrap());
            assert!(read(out.to_string_lossy().into_owned()).is_err());
            /* and an installed font is read */
            if let Some(f) = system_fonts(None).into_iter().next() { assert!(read(f.path).is_ok()); }
        }
        let _ = std::fs::remove_dir_all(&dir);
    }
    #[test]
    fn font_files_are_found_three_folders_down_and_no_further() {
        let dir = std::env::temp_dir().join(format!("pdfbrick-font-walk-{}", crate::runs::new_name()));
        let deep = dir.join("a").join("b").join("c");
        std::fs::create_dir_all(deep.join("d")).unwrap();
        for (d, f) in [(&dir, "one.TTF"), (&dir, "notes.txt"), (&deep, "three.otf"), (&deep, "set.ttc"), (&deep.join("d"), "four.ttf")] { std::fs::write(d.join(f), b"x").unwrap(); }
        let mut found = Vec::new();
        walk(&dir, &mut found, 0);
        let mut names: Vec<String> = found.iter().map(|p| p.file_name().unwrap().to_string_lossy().into_owned()).collect();
        names.sort();
        assert_eq!(names, ["one.TTF", "set.ttc", "three.otf"]);
        walk(&dir.join("missing"), &mut found, 0);
        let _ = std::fs::remove_dir_all(&dir);
    }
    #[test]
    fn a_kept_font_list_is_used_and_no_font_file_read_again() {
        let store = std::env::temp_dir().join(format!("pdfbrick-font-list-{}.json", crate::runs::new_name()));
        let (first, _) = scan(Some(&store));
        let (again, read) = scan(Some(&store));
        let _ = std::fs::remove_file(&store);
        assert_eq!(read, 0, "font files were read again");
        let key = |v: &[FontFace]| v.iter().map(|f| format!("{}|{}|{}|{}|{}|{}", f.family, f.path, f.bold, f.italic, f.index, f.scripts)).collect::<Vec<_>>();
        assert_eq!(key(&first), key(&again));
    }
    #[test]
    fn installed_fonts_are_listed_by_family_with_their_scripts() {
        let list = system_fonts(None);
        assert!(list.windows(2).all(|w| w[0].family.to_lowercase() <= w[1].family.to_lowercase()));
        assert!(list.iter().all(|f| !f.family.starts_with('.') && f.scripts < (1 << SCRIPTS.len())));
        /* a font with Han letters says so in its first bit */
        if let Some(cjk) = list.iter().find(|f| f.family == "SimSun" || f.family == "Microsoft YaHei") { assert_eq!(cjk.scripts & 1, 1); }
        if cfg!(windows) && std::env::var("WINDIR").is_ok() { assert!(!list.is_empty()); }
    }
    /* a pipe called .ttf held the list for ever, and any file in a font folder was given to the page */
    #[cfg(unix)]
    #[test]
    fn only_real_fonts_are_listed_and_read_a_linked_one_too() {
        let dir = std::env::temp_dir().join(format!("pdfbrick-font-odd-{}", crate::runs::new_name())); let (fonts, else_) = (dir.join("fonts"), dir.join("elsewhere"));
        std::fs::create_dir_all(&fonts).unwrap(); std::fs::create_dir_all(&else_).unwrap();
        let real = Path::new(env!("CARGO_MANIFEST_DIR")).join("..").join("public/fonts/Carlito-Regular.ttf"); std::fs::copy(real, else_.join("Mine.ttf")).unwrap();
        std::os::unix::fs::symlink(else_.join("Mine.ttf"), fonts.join("Linked.ttf")).unwrap();
        std::os::unix::fs::symlink(&dir, fonts.join("round")).unwrap();
        std::fs::write(fonts.join("notes.txt"), b"private").unwrap(); std::fs::write(fonts.join("notes.ttf"), b"private").unwrap();
        std::fs::File::create(fonts.join("huge.otf")).unwrap().set_len(LARGEST + 1).unwrap();
        assert!(std::process::Command::new("mkfifo").arg(fonts.join("pipe.ttf")).status().unwrap().success());
        let mut found = Vec::new(); walk(&fonts, &mut found, 0); found.sort();
        assert_eq!(found, [fonts.join("Linked.ttf"), fonts.join("notes.ttf")]);
        let dirs = [fonts.clone()]; let read = |p: PathBuf| installed(&dirs, &p).is_some();
        assert!(read(fonts.join("Linked.ttf")));
        assert!(!read(else_.join("Mine.ttf")) && !read(fonts.join("..").join("elsewhere").join("Mine.ttf")));
        for n in ["notes.txt", "notes.ttf", "huge.otf", "pipe.ttf"] { assert!(!read(fonts.join(n)), "{n}"); }
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
