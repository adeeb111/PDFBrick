// One icon family: 24px grid, 1.75 stroke, round caps. No emoji anywhere.
const p = (d: string) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
/** An icon that points along the line (back, forward, undo, redo): it turns round in a right-to-left window. */
const pd = (d: string) => `<svg class="ico dirarrow" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;

export const icons = {
  logo: `<svg class="logo" width="18" height="18" viewBox="0 0 1024 1024" aria-hidden="true"><rect width="1024" height="1024" rx="224" fill="#A6321F"/><path d="M272 152H600L752 304V872H272Z" fill="#FBF3EA"/><g stroke="#A6321F" stroke-width="30"><path d="M240 316H784M240 470H784"/><path d="M488 128V316M392 316V470M632 316V470"/></g><path d="M600 152V304H752Z" fill="#E8A08A"/><path transform="translate(380 232) scale(0.03077)" d="m-90 2030 45-863a95 95 0 0 0-111-98l-859 151 116-320a65 65 0 0 0-20-73l-941-762 212-99a65 65 0 0 0 34-79l-186-572 542 115a65 65 0 0 0 73-38l105-247 423 454a65 65 0 0 0 111-57l-204-1052 327 189a65 65 0 0 0 91-27l332-652 332 652a65 65 0 0 0 91 27l327-189-204 1052a65 65 0 0 0 111 57l423-454 105 247a65 65 0 0 0 73 38l542-115-186 572a65 65 0 0 0 34 79l212 99-941 762a65 65 0 0 0-20 73l116 320-859-151a95 95 0 0 0-111 98l45 863z" fill="#A6321F"/><rect x="176" y="560" width="672" height="250" rx="44" fill="#A6321F"/><g fill="none" stroke="#FBF3EA" stroke-width="46" stroke-linejoin="round" stroke-linecap="square"><path d="M292 755V615H352A42 42 0 0 1 352 699H292"/><path d="M462 615V755H498A70 70 0 0 0 498 615Z"/><path d="M652 755V615H742M652 688H727"/></g></svg>`,
  open: p('<path d="M3 7h6l2 2h10v10H3z"/>'),
  save: p('<path d="M5 3h11l3 3v15H5z"/><path d="M8 3v5h7V3M8 21v-7h8v7"/>'),
  merge: p('<path d="M8 3h8v6H8zM8 15h8v6H8z"/><path d="M12 9v6"/>'),
  split: p('<path d="M4 4h16v6H4zM4 14h16v6H4z"/>'),
  rotate: p('<path d="M20 12a8 8 0 1 1-2.3-5.7"/><path d="M20 4v5h-5"/>'),
  trash: p('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>'),
  reverse: p('<path d="M7 4v16M4 17l3 3 3-3M17 20V4M14 7l3-3 3 3"/>'),
  undo: pd('<path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>'),
  redo: pd('<path d="m15 14 5-5-5-5"/><path d="M20 9H9a5 5 0 0 0 0 10h3"/>'),
  zoomIn: p('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5M11 8v6M8 11h6"/>'),
  zoomOut: p('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5M8 11h6"/>'),
  sign: p('<path d="M3 17c3-1 4-9 6-9s1 8 3 8 2-4 4-4 1 3 3 3"/><path d="M3 21h18"/>'),
  print: p('<path d="M7 8V3h10v5"/><rect x="3" y="8" width="18" height="9" rx="2"/><path d="M7 14h10v7H7z"/>'),
  share: p('<path d="M12 15V3M7 8l5-5 5 5"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/>'),
  scan: p('<path d="M3 8V5a2 2 0 0 1 2-2h3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M8 21H5a2 2 0 0 1-2-2v-3M3 12h18"/>'),
  search: p('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>'),
  close: p('<path d="M6 6l12 12M18 6 6 18"/>'),
  plus: p('<path d="M12 5v14M5 12h14"/>'),
  sun: p('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
  moon: p('<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>'),
  terminal: p('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="m7 9 3 3-3 3M12 15h5"/>'),
  settings: p('<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>'),
  check: p('<path d="m5 12 5 5 9-10"/>'),
  back: pd('<path d="m15 18-6-6 6-6"/>'),
  forward: pd('<path d="m9 18 6-6-6-6"/>'),
};
