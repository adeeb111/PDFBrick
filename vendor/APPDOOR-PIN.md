# AppDoor in PDFBrick: the pinned copy

`vendor/appdoor/` is the door for AI apps from MindBot's repository (`appdoor/native`, a Rust crate), brought in whole.
PDFBrick's side of it is `src-tauri/src/agents.rs`; what AI apps may ask for is `src-tauri/abilities.json`.

| | |
| --- | --- |
| Repository | github.com/adeeb111/MindBot, folder `appdoor/native` |
| Commit | `d17e378f` (30 December 2026), the same as `vendor/mindbot/` |

To replace it: copy that folder of the new commit over this one, whole, and change the commit above. A bug in it is fixed
in MindBot's repository.
