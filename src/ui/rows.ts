// Menu and picker rows with a small icon in front, so a list is read by its pictures first and its words second.
// The same family as icons.ts: 24px grid, 1.75 stroke, round caps. The tile behind each icon takes the accent tint,
// so it follows the chosen accent and dark mode.
import { esc } from '../app/dom';

const P: Record<string, string> = {
  open: '<path d="M3 7h6l2 2h10v10H3z"/>',
  doc: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>',
  pdf: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M8.5 17v-4h1.5a1.2 1.2 0 0 1 0 2.4H8.5M13 13v4h.8a2 2 0 0 0 0-4z"/>',
  slides: '<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M12 16v3M8 21l4-2 4 2"/>',
  sheet: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 10h16M4 15h16M10 4v16"/>',
  draw: '<path d="m4 20 4-1L19 8a2.1 2.1 0 0 0-3-3L5 16z"/><path d="m14 7 3 3"/>',
  template: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><path d="M13 16.5h7M16.5 13v7"/>',
  project: '<rect x="3" y="5" width="8" height="6" rx="1"/><rect x="13" y="5" width="8" height="6" rx="1"/><rect x="8" y="13" width="8" height="6" rx="1"/>',
  packed: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><rect x="8" y="12" width="3.5" height="3" rx=".5"/><rect x="12.5" y="12" width="3.5" height="3" rx=".5"/><rect x="10.25" y="16" width="3.5" height="2.5" rx=".5"/>',
  story: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m10 9.5 4.5 2.5-4.5 2.5z"/>',
  save: '<path d="M5 3h11l3 3v15H5z"/><path d="M8 3v5h7V3M8 21v-7h8v7"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  book: '<path d="M4 5a2 2 0 0 1 2-2h13v15H6a2 2 0 0 0-2 2z"/><path d="M4 20a2 2 0 0 0 2 2h13v-4"/>',
  cards: '<rect x="3" y="7" width="14" height="11" rx="1.5"/><path d="M7 4h12a2 2 0 0 1 2 2v9"/>',
  quote: '<path d="M9 7H6a2 2 0 0 0-2 2v3h5V7zM9 12c0 3-1.5 5-4 5.5M19 7h-3a2 2 0 0 0-2 2v3h5V7zM19 12c0 3-1.5 5-4 5.5"/>',
  search: '<circle cx="11" cy="11" r="6"/><path d="m20 20-4.5-4.5"/>',
  pages: '<rect x="4" y="3" width="7" height="8" rx="1"/><rect x="13" y="3" width="7" height="8" rx="1"/><rect x="4" y="13" width="7" height="8" rx="1"/><rect x="13" y="13" width="7" height="8" rx="1"/>',
  contents: '<path d="M8 6h12M8 12h12M8 18h12"/><path d="M4 6h.01M4 12h.01M4 18h.01"/>',
  page: '<rect x="5" y="3" width="14" height="18" rx="2"/>',
  import: '<path d="M12 3v12M7 10l5 5 5-5"/><path d="M5 19h14"/>',
  export: '<path d="M12 15V3M7 8l5-5 5 5"/><path d="M5 19h14"/>',
  code: '<path d="m8 8-4 4 4 4M16 8l4 4-4 4"/>',
  everything: '<circle cx="6" cy="6" r="2"/><circle cx="12" cy="6" r="2"/><circle cx="18" cy="6" r="2"/><circle cx="6" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="18" cy="12" r="2"/><circle cx="6" cy="18" r="2"/><circle cx="12" cy="18" r="2"/><circle cx="18" cy="18" r="2"/>',
  everyday: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>',
  office: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 13h18"/>',
  network: '<rect x="9" y="3" width="6" height="5" rx="1"/><rect x="3" y="16" width="6" height="5" rx="1"/><rect x="15" y="16" width="6" height="5" rx="1"/><path d="M12 8v4M6 16v-4h12v4"/>',
  research: '<path d="M22 9 12 4 2 9l10 5z"/><path d="M6 11v5c3 2 9 2 12 0v-5"/>',
  media: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="m21 15-5-5-8 9"/>',
  print: '<path d="M7 9V3h10v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M7 14h10v7H7z"/>',
  form: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h3"/><rect x="8" y="15" width="8" height="3" rx=".5"/>',
  scan: '<path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2"/><path d="M4 12h16"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  flow: '<rect x="3" y="4" width="7" height="6" rx="1.5"/><rect x="14" y="14" width="7" height="6" rx="1.5"/><path d="M6.5 10v4a3 3 0 0 0 3 3H14"/>',
  stamp: '<path d="M9 13V9a3 3 0 1 1 6 0v4"/><rect x="4" y="13" width="16" height="4" rx="1"/><path d="M5 20h14"/>',
  mark: '<path d="M5 19 19 5"/><path d="M7 5h12v12"/>',
  header: '<path d="M5 3h14v18H5z"/><path d="M8 6h8M8 18h8"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  picture: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="m21 15-5-5-8 9"/>',
};

/** Just the icon tile, for rows built elsewhere. Unknown names give an empty tile rather than nothing, so rows line up. */
export const lead = (name: string) => `<span class="ri" aria-hidden="true"><svg class="ico" viewBox="0 0 24 24">${P[name] ?? ''}</svg></span>`;

/** The same tile in a colour of its own (a watermark's colour), still quiet: a light wash behind a coloured line. */
export const leadIn = (name: string, colour: string) => `<span class="ri" aria-hidden="true" style="--ri:${colour}"><svg class="ico" viewBox="0 0 24 24">${P[name] ?? ''}</svg></span>`;

/** A row's inside: icon, name, and one short line. The words are escaped. */
export const row = (icon: string, label: string, hint?: string) =>
  `${lead(icon)}<span class="rt"><b>${esc(label)}</b>${hint ? `<span>${esc(hint)}</span>` : ''}</span>`;
