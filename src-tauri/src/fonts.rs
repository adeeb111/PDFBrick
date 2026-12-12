// Lists the fonts installed on Windows (all users and the current user) and reads one font
// file for embedding into a PDF. Reading C:\Windows\Fonts needs no admin rights.
use serde::Serialize;
use std::path::{Path, PathBuf};

#[derive(Serialize, Clone)]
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

fn scripts_of(face: &ttf_parser::Face) -> u32 {
    SCRIPTS.iter().enumerate().filter(|(_, c)| face.glyph_index(**c).is_some()).fold(0, |m, (i, _)| m | (1 << i))
}

fn font_dirs() -> Vec<PathBuf> {
    let mut v = Vec::new();
    if let Ok(w) = std::env::var("WINDIR") { v.push(Path::new(&w).join("Fonts")); }
    if let Ok(l) = std::env::var("LOCALAPPDATA") { v.push(Path::new(&l).join("Microsoft").join("Windows").join("Fonts")); }
    if cfg!(target_os = "macos") { v.push("/Library/Fonts".into()); v.push("/System/Library/Fonts".into()); }
    if cfg!(target_os = "linux") { v.push("/usr/share/fonts".into()); }
    v
}

fn walk(dir: &Path, out: &mut Vec<PathBuf>, depth: u8) {
    let Ok(rd) = std::fs::read_dir(dir) else { return };
    for e in rd.flatten() {
        let p = e.path();
        if p.is_dir() && depth < 3 { walk(&p, out, depth + 1); continue; }
        let ext = p.extension().and_then(|s| s.to_str()).unwrap_or("").to_ascii_lowercase();
        if ext == "ttf" || ext == "otf" || ext == "ttc" { out.push(p); }
    }
}

fn family_of(face: &ttf_parser::Face) -> Option<String> {
    let names = face.names();
    // typographic family (16) first, then family (1); prefer English
    for id in [16u16, 1] {
        let mut any = None;
        for n in names.into_iter().filter(|n| n.name_id == id) {
            if let Some(s) = n.to_string() {
                if n.language_id == 0x0409 { return Some(s); }
                any.get_or_insert(s);
            }
        }
        if any.is_some() { return any; }
    }
    None
}

/// async: it reads every installed font file, which on the window's thread froze the window for seconds.
#[tauri::command]
pub async fn list_system_fonts() -> Vec<FontFace> {
    crate::files::off_thread(|| Ok(system_fonts())).await.unwrap_or_default()
}

fn system_fonts() -> Vec<FontFace> {
    let mut files = Vec::new();
    for d in font_dirs() { walk(&d, &mut files, 0); }
    let mut out = Vec::new();
    for p in files {
        let Ok(data) = std::fs::read(&p) else { continue };
        let n = ttf_parser::fonts_in_collection(&data).unwrap_or(1);
        for i in 0..n {
            let Ok(face) = ttf_parser::Face::parse(&data, i) else { continue };
            let Some(family) = family_of(&face) else { continue };
            if family.starts_with('.') { continue; }
            out.push(FontFace { family, path: p.to_string_lossy().into(), bold: face.is_bold(), italic: face.is_italic(), index: i, scripts: scripts_of(&face) });
        }
    }
    out.sort_by_key(|f| f.family.to_lowercase());
    out
}

/// Reads one font file. Only files inside the system font folders can be read.
#[tauri::command]
pub async fn read_font(path: String) -> Result<tauri::ipc::Response, String> {
    crate::files::off_thread(move || {
        /* one answer whether the path is missing or outside the font folders, so this never tells the page which files exist */
        const NO: &str = "Only installed fonts can be read.";
        let p = std::fs::canonicalize(&path).map_err(|_| NO.to_string())?;
        let ok = font_dirs().iter().filter_map(|d| std::fs::canonicalize(d).ok()).any(|d| p.starts_with(d));
        if !ok { return Err(NO.into()); }
        let data = std::fs::read(&p).map_err(|_| NO.to_string())?;
        Ok(tauri::ipc::Response::new(data))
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
            if let Some(f) = system_fonts().into_iter().next() { assert!(read(f.path).is_ok()); }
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
    fn installed_fonts_are_listed_by_family_with_their_scripts() {
        let list = system_fonts();
        assert!(list.windows(2).all(|w| w[0].family.to_lowercase() <= w[1].family.to_lowercase()));
        assert!(list.iter().all(|f| !f.family.starts_with('.') && f.scripts < (1 << SCRIPTS.len())));
        /* a font with Han letters says so in its first bit */
        if let Some(cjk) = list.iter().find(|f| f.family == "SimSun" || f.family == "Microsoft YaHei") { assert_eq!(cjk.scripts & 1, 1); }
        if cfg!(windows) && std::env::var("WINDIR").is_ok() { assert!(!list.is_empty()); }
    }
}
