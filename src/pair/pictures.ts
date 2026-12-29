// The small drawings of a phone and a PC: how they are connected, and that they are (src/pair/pc.ts, phone.ts).
const draw = (w: number, d: string) => `<svg class="pairpic" aria-hidden="true" width="${w}" height="52" viewBox="0 0 ${w} 52" fill="none" stroke="currentColor" stroke-width="1.800" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const phone = (x: number, on = '') => `<rect x="${x}" y="16" width="17" height="31" rx="3"/><path d="M${x + 7} 43h3"/>${on}`;
const pc = (x: number, on = '') => `<rect x="${x}" y="16" width="40" height="25" rx="2.500"/><path d="M${x + 20} 41v6M${x + 11} 47h18"/>${on}`;
const code = (x: number, y: number) => `<path d="M${x} ${y}h5v5h-5zM${x + 9} ${y}h5v5h-5zM${x} ${y + 9}h5v5h-5zM${x + 9} ${y + 9}h2M${x + 14} ${y + 14}h-2"/>`;
const text = (x: number, y: number, s: string) => `<text x="${x}" y="${y}">${s}</text>`;

/** both under one Wi-Fi */
export const SAME_WIFI = draw(92, `${phone(6)}${pc(46)}<path d="M23 7.500a14 14 0 0 1 20 0M27 11.500a8.500 8.500 0 0 1 12 0"/><circle cx="33" cy="15.500" r="1" fill="currentColor"/>`);
/** the phone looks at the code on the PC */
export const SCAN = draw(92, `${phone(6)}${pc(46, code(59, 21.500))}<path stroke-dasharray="3 4" d="M25 27l19-7M25 35l19 4"/>`);
/** the same number on both */
export const SAME_NUMBER = draw(92, `${phone(6, text(14.500, 34, '42'))}${pc(46, text(66, 33, '42'))}<path d="M29 28h10M29 33h10"/>`);
/** connected: a line between them with a tick on it */
export const LINKED = draw(150, `${phone(6)}${pc(104)}<path d="M29 31h26M75 31h23"/><circle class="yes" cx="65" cy="31" r="10"/><path class="tick" d="m60.500 31.300 3.200 3.200 6-6.500"/>`);
