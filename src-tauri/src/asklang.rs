// Ask's languages: one folder on this PC (Documents\PDFBrick\Ask languages) holding the English words Ask says, as a
// file anyone can translate with any AI tool, and the translations people put back there. Only that folder, only
// .json files of at most 1 MB, are read; nothing is sent anywhere.

use std::path::PathBuf;
use tauri::{AppHandle, Manager};

const TEMPLATE: &str = "English (translate me).json";
const MOST: u64 = 1024 * 1024;

fn dir(app: &AppHandle) -> Result<PathBuf, String> {
    let d = app.path().document_dir().map_err(|e| e.to_string())?.join("PDFBrick").join("Ask languages");
    std::fs::create_dir_all(&d).map_err(|e| e.to_string())?;
    Ok(d)
}

#[derive(serde::Serialize)]
pub struct Langs { dir: String, files: Vec<(String, String)> }

/// Writes the English words (the page's own list) to translate, and returns the folder and every translation in it.
#[tauri::command]
pub async fn ask_languages(app: AppHandle, template: String) -> Result<Langs, String> {
    crate::files::off_thread(move || {
        let d = dir(&app)?;
        if template.len() as u64 <= MOST { put(&d.join(TEMPLATE), &template); }
        let mut files = Vec::new();
        for e in std::fs::read_dir(&d).map_err(|e| e.to_string())?.flatten() {
            let (p, name) = (e.path(), e.file_name().to_string_lossy().to_string());
            if name == TEMPLATE || p.extension().and_then(|x| x.to_str()).map(|x| x.to_lowercase()) != Some("json".into()) { continue; }
            if e.metadata().map(|m| !m.is_file() || m.len() > MOST).unwrap_or(true) { continue; }
            if let Ok(text) = std::fs::read_to_string(&p) { files.push((name, text)); }
            if files.len() >= 50 { break; }
        }
        Ok(Langs { dir: d.to_string_lossy().to_string(), files })
    }).await
}

/// Written over a file of ours only: a link of that name could lead to another file, which would then be lost.
fn put(at: &std::path::Path, template: &str) {
    if std::fs::symlink_metadata(at).is_ok_and(|m| !m.is_file()) { return; }
    let _ = std::fs::write(at, template.as_bytes());
}

/// Opens the languages folder in the file manager.
#[tauri::command]
pub fn ask_languages_open(app: AppHandle) -> Result<(), String> {
    let d = dir(&app)?;
    #[cfg(windows)]
    let r = std::process::Command::new("explorer").arg(&d).spawn();
    #[cfg(target_os = "macos")]
    let r = std::process::Command::new("open").arg(&d).spawn();
    #[cfg(target_os = "linux")]
    let r = crate::linux::open(&d);
    r.map(|_| ()).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn the_words_to_translate_are_never_written_through_a_link() {
        let d = std::env::temp_dir().join(format!("pdfbrick-asklang-{}", crate::runs::new_name()));
        std::fs::create_dir_all(&d).unwrap();
        let (mine, at) = (d.join("notes.json"), d.join(TEMPLATE));
        put(&at, "one"); put(&at, "two");
        assert_eq!(std::fs::read(&at).unwrap(), b"two");
        std::fs::remove_file(&at).unwrap(); std::fs::write(&mine, b"mine").unwrap();
        #[cfg(windows)]
        let linked = std::os::windows::fs::symlink_file(&mine, &at);
        #[cfg(unix)]
        let linked = std::os::unix::fs::symlink(&mine, &at);
        /* (Windows lets only some people make links) */
        if linked.is_ok() { put(&at, "three"); assert_eq!(std::fs::read(&mine).unwrap(), b"mine"); } else { eprintln!("no links here: not checked"); }
        std::fs::remove_dir_all(&d).unwrap();
    }
}
