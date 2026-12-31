/** Pages for the folder index (folder-index.ts) in IndexedDB, for a browser or the desktop app's WebView: one database
 *  per name, one object store; a flush is one transaction, keys by prefix through a key range. Without a name, the
 *  database of the namespace the bot works in when it is first used ("<space>-folder"; "mindbot-folder" for the
 *  default one), so two bots on one origin never share a folder index. An open that is blocked
 *  fails instead of waiting for ever. */
export declare function idbPages(name?: string): import("../folder-index.js").PageStore;
