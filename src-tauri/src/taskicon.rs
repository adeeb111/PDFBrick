//! The window's icon follows what is open (UI redesign 1.1): PDFBrick's logo on the start screen, the DOC icon while a
//! Word document is open, XLS in a spreadsheet, and so on, so the taskbar says which kind of file this window holds. The
//! pinned shortcut and the Start menu keep the logo. (Linux: on X11; a Wayland desktop takes the icon from the app's menu
//! entry and knows none of a window's own, so there it stays the logo.) Only the icons built into the program can be chosen.
use tauri::image::Image;
use tauri::Manager;

fn bytes(kind: &str) -> Option<&'static [u8]> {
    Some(match kind {
        "pdf" => include_bytes!("../icons/files/pdf.png"),
        "doc" => include_bytes!("../icons/files/docx.png"),
        "xls" => include_bytes!("../icons/files/xlsx.png"),
        "ppt" => include_bytes!("../icons/files/pptx.png"),
        "csv" => include_bytes!("../icons/files/csv.png"),
        "md" => include_bytes!("../icons/files/md.png"),
        "html" => include_bytes!("../icons/files/html.png"),
        "db" => include_bytes!("../icons/files/db.png"),
        "brick" => include_bytes!("../icons/files/brick.png"),
        "app" => include_bytes!("../icons/128x128@2x.png"),
        _ => return None,
    })
}

/// Sets the main window's icon to the one for `kind` ("app" for the logo); an unknown kind changes nothing.
#[tauri::command]
pub fn set_task_icon(app: tauri::AppHandle, kind: String) -> Result<(), String> {
    let Some(b) = bytes(&kind) else { return Ok(()) };
    let img = Image::from_bytes(b).map_err(|e| e.to_string())?;
    if let Some(w) = app.get_webview_window("main") { w.set_icon(img).map_err(|e| e.to_string())?; }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn every_kind_has_a_readable_icon() {
        for k in ["app", "pdf", "doc", "xls", "ppt", "csv", "md", "html", "db", "brick"] {
            let b = bytes(k).expect(k);
            assert!(Image::from_bytes(b).is_ok(), "{k}");
        }
        assert!(bytes("../../secret").is_none());
    }
}
