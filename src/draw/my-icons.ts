// Draw ▸ your own icons (TopoDraw's icon library): pictures imported once from the PC (SVG, PNG, JPG; nothing is
// fetched) and kept on this computer, to place like any device. An icon placed in a drawing is a picture in it, so a
// saved or shared drawing shows it anywhere. An SVG is drawn once into a picture at import (nothing in it runs).
export interface MyIcon { id: string; name: string; src: string }
const KEY = 'pdfbrick.draw.icons';
const MAX = 60, SIDE = 192;

export function myIcons(): MyIcon[] {
  try { const l = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(l) ? l.filter((x): x is MyIcon => !!x && typeof x.id === 'string' && typeof x.name === 'string' && /^data:image\/(png|jpeg);base64,/.test(x.src)).slice(0, MAX) : []; } catch { return []; }
}
function keep(l: MyIcon[]): boolean { try { localStorage.setItem(KEY, JSON.stringify(l.slice(0, MAX))); return true; } catch { return false; } }

/** A file made an icon: drawn into a square picture (its shape kept, on a clear background). */
async function iconOf(f: File): Promise<string> {
  const url = URL.createObjectURL(f.type === 'image/svg+xml' || /\.svg$/i.test(f.name) ? new Blob([await f.text()], { type: 'image/svg+xml' }) : f);
  try {
    const img = new Image(); img.src = url; await img.decode();
    const w = img.naturalWidth || SIDE, h = img.naturalHeight || SIDE, k = SIDE / Math.max(w, h);
    const c = document.createElement('canvas'); c.width = c.height = SIDE;
    c.getContext('2d')!.drawImage(img, (SIDE - w * k) / 2, (SIDE - h * k) / 2, w * k, h * k);
    return c.toDataURL('image/png');
  } finally { URL.revokeObjectURL(url); }
}

/** Adds icons; says how many went in, and false when this computer's storage for them is full. */
export async function addIcons(files: File[]): Promise<{ added: number; full: boolean; unread: number }> {
  const l = myIcons(); let added = 0, unread = 0;
  for (const f of files) {
    if (l.length >= MAX || f.size > 2_000_000) { unread++; continue; }
    try { l.push({ id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, name: f.name.replace(/\.[^.]+$/, '').slice(0, 40), src: await iconOf(f) }); added++; } catch { unread++; }
  }
  const ok = keep(l);
  return { added: ok ? added : 0, full: !ok, unread };
}
export const removeIcon = (id: string) => keep(myIcons().filter(x => x.id !== id));
