//! Opens AppDoor's yes card with a made-up request, to look at it on Windows: `cargo run --example card -- merge light`, `-- router dark open`.
//! "merge": a PDFBrick-like merge of five files by a local agent. "router": an AdeeboMeter-like router restart from a remote controller, with
//! Windows Hello next. "open" shows the exact details at once; "contrast" paints it in high contrast colours (a dark contrast theme, without turning the PC's on). It closes by itself as a no after APPDOOR_CARD_SECS (20) seconds.
//! The icon is the .ico named in the brand beside this program, when it is there; else the program's own, else the app's first letter.
use appdoor::consent::{brand_of, compose, preview};
use serde_json::json;
use std::time::{Duration, Instant};

fn main() {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let which = a.first().map(String::as_str).unwrap_or("merge");
    let theme = a.get(1).map(String::as_str).unwrap_or("auto");
    let open = a.iter().any(|x| x == "open");
    let contrast = a.iter().any(|x| x == "contrast");
    let secs = std::env::var("APPDOOR_CARD_SECS").ok().and_then(|s| s.parse().ok()).unwrap_or(20);
    let hidden = "\u{2022}\u{2022}\u{2022} (hidden)";
    let (manifest, cap, inputs, client, remote, strong) = if which == "router" {
        (
            json!({ "app_id": "adeebometer", "brand": { "name": "AdeeboMeter", "accent": "#58A6FF", "icon": "AdeeboMeter.ico", "theme": theme } }),
            json!({ "id": "restart_router", "level": "P3", "what": "Restart the router.", "timeout_ms": 120000, "cost": "light", "side_effects": ["device_config"],
                "execution": { "access": "modify", "connectivity": "local_network", "recovery": "irreversible", "approval": "strong_single" },
                "inputs": { "type": "object", "properties": { "router": { "type": "string", "format": "hostname" }, "reason": { "type": "string" }, "admin_password": { "type": "string", "writeOnly": true } } } }),
            json!({ "router": "192.168.1.1", "reason": "Speed fell to 2 Mbps for 20 minutes", "admin_password": hidden }),
            "Claude Code", Some("Kitchen tablet"), true,
        )
    } else {
        (
            json!({ "app_id": "pdfbrick", "brand": { "name": "PDFBrick", "accent": "#1F5FD6", "icon": "icon.ico", "theme": theme } }),
            json!({ "id": "merge_pdfs", "level": "P2", "what": "Merge PDFs into one new file.", "timeout_ms": 30000, "cost": "heavy", "side_effects": ["new_file"],
                "execution": { "access": "create", "connectivity": "offline", "recovery": "transactional", "approval": "yes_card" },
                "inputs": { "type": "object", "properties": { "files": { "type": "array", "items": { "type": "string" } }, "output": { "type": "string" } } } }),
            json!({ "files": ["C:\\Users\\me\\Documents\\Project\\quote-2026.pdf", "C:\\Users\\me\\Documents\\Project\\site-photos.pdf", "C:\\Users\\me\\Documents\\Project\\terms.pdf", "C:\\Users\\me\\Documents\\Project\\drawings-rev-b.pdf", "C:\\Users\\me\\Documents\\Project\\notes.pdf"], "output": "C:\\Users\\me\\Documents\\Project-pack.pdf" }),
            "Claude Code", None, false,
        )
    };
    let brand = brand_of(&manifest);
    let card = compose(&brand.name, &cap, cap["what"].as_str().unwrap_or(""), &inputs, client, remote, strong);
    let yes = preview(&card, &brand, Instant::now() + Duration::from_secs(secs), open, contrast);
    println!("allowed: {yes}");
}
