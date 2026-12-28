// The whole fonts the app's page has: PDFBrick's own, and those installed (the Windows app only).
import { fontFiles, type Fetch } from './font-files';

export const ownFetch: Fetch = async file => {
  try { const r = await fetch(new URL(`./fonts/${file}.ttf`, location.href).href); return r.ok ? new Uint8Array(await r.arrayBuffer()) : null; } catch { return null; }
};
/* the whole font on this computer that a file's font was made from, by its name */
export const installed: Fetch = async name => {
  if (typeof window === 'undefined' || !('__TAURI_INTERNALS__' in window)) return null;
  const F = await import('./fonts'), plain = (s: string) => s.replace(/[^\p{L}\p{N}]/gu, '').toLowerCase();
  const bold = /bold/i.test(name), italic = /italic|oblique/i.test(name), want = plain(name.replace(/[,-](Bold|Italic|Regular|Oblique|MT|PS)+.*$/i, ''));
  const fam = (await F.listFamilies()).find(x => x.source === 'system' && plain(x.family) === want);
  return fam ? (await F.loadFace(fam.family, bold, italic))?.bytes ?? null : null;
};
fontFiles.own = ownFetch; fontFiles.installed = installed;
