// Meaning search (Ask PDFBrick): a small word-meaning model (Model2Vec potion-base-8M, MIT, about 30 MB) shipped
// inside the installer (scripts/fetch-meaning.mjs fetches it when the installer is built). The app never downloads
// it and sends nothing anywhere: these commands only read the two files from the app's own folder. The model is a
// table of numbers per word piece; the sums are done in src/agent/meaning.ts.
use tauri::Manager;

const FILES: [&str; 2] = ["tokenizer.json", "model.safetensors"];

fn path(app: &tauri::AppHandle, name: &str) -> Option<std::path::PathBuf> {
    if !FILES.contains(&name) { return None; }
    let p = app.path().resource_dir().ok()?.join("meaning").join(name);
    p.is_file().then_some(p)
}

/// True when the installer brought the model (a build made without it answers by word search only).
#[tauri::command]
pub fn meaning_ready(app: tauri::AppHandle) -> bool {
    FILES.iter().all(|n| path(&app, n).is_some())
}

/// async: the 30 MB model was read on the window's thread.
#[tauri::command]
pub async fn meaning_read(app: tauri::AppHandle, name: String) -> Result<tauri::ipc::Response, String> {
    crate::files::off_thread(move || {
        let p = path(&app, &name).ok_or_else(|| "The meaning model is not in this copy of PDFBrick.".to_string())?;
        Ok(tauri::ipc::Response::new(std::fs::read(p).map_err(|e| e.to_string())?))
    }).await
}

/// Ask PDFBrick's knowledge packs shipped in the installer (packs/linux.json: tldr-pages). Only the packs named here.
const PACKS: [&str; 1] = ["linux.json"];
#[tauri::command]
pub async fn pack_read(app: tauri::AppHandle, name: String) -> Result<tauri::ipc::Response, String> {
    if !PACKS.contains(&name.as_str()) { return Err("Not a knowledge pack.".to_string()); }
    crate::files::off_thread(move || {
        let p = app.path().resource_dir().map_err(|e| e.to_string())?.join("packs").join(&name);
        Ok(tauri::ipc::Response::new(std::fs::read(p).map_err(|_| "This pack is not in this copy of PDFBrick.".to_string())?))
    }).await
}

#[cfg(test)]
mod tests {
    #[test]
    fn only_its_own_two_files() {
        assert!(super::FILES.contains(&"model.safetensors"));
        assert!(!super::FILES.contains(&"../secrets.json"));
    }
    #[test]
    fn only_the_linux_pack() {
        assert_eq!(super::PACKS, ["linux.json"]);
        assert!(!super::PACKS.contains(&"../linux.json"));
    }
}
