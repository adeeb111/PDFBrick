// Posters and flyers: an event poster, a sale flyer, a notice, a "lost" sign with tear-off strips, a menu, a workshop
// flyer with a sign-up QR code, a sheet of business cards and a folded card. Each is a page of boxes and text boxes,
// so every word, colour and picture can be changed in place; none needs a picture from outside (photo spots say where
// one goes). Letter paper, in the app's own quiet palette: ink, one brick red, greys.
import { qrFor, QUIET } from '../tools/edit/qr-code';
import type { DPage } from '../draw/model';
import { emptyPage } from '../draw/model';
import { frame, text, box, id } from './templates';

const INK = '#16181D', GREY = '#5B6270', SOFT = '#9AA1AD', BRICK = '#A6321F', TINT = '#FBEDE9', PAPER = '#EEF0F3';
export const LETTER = { w: 612, h: 792 };
const W = LETTER.w, H = LETTER.h;

/** A dashed-looking grey area that says what goes there; a picture pasted onto it replaces it. */
const spot = (p: DPage, x: number, y: number, w: number, h: number, what: string) =>
  p.boxes.push(box({ text: what, x: x + w / 2, y: y + h / 2, w, h, color: SOFT, fill: PAPER, fs: 12 }));
const band = (p: DPage, y: number, h: number, colour = BRICK) => p.boxes.push(box({ text: '', x: W / 2, y: y + h / 2, w: W, h, color: colour, fill: colour }));
const line = (p: DPage, x1: number, y1: number, x2: number, y2: number, col = SOFT) =>
  p.ink.push({ id: id('K:'), col, kind: 'pen', straight: true, pts: [[x1, y1, 1], [x2, y2, 1]] });
const when = () => new Date(Date.now() + 14 * 864e5).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

function eventPoster(): DPage[] {
  const p = emptyPage();
  spot(p, 0, 0, W, 330, 'Your photo here: paste or drag a picture onto the page');
  p.frames.push(
    frame(48, 362, W - 96, text('Event name', 52, INK, 'left', 700), 64),
    frame(48, 434, W - 96, text('One line on why people should come', 18, GREY), 26),
  );
  [['When', `${when()}, 7 pm`], ['Where', 'Place name, street, city'], ['Tickets', 'Free entry, all welcome']].forEach(([k, v], i) => {
    const y = 506 + i * 72;
    p.frames.push(frame(48, y, 120, text(k, 13, BRICK, 'left', 700)), frame(48, y + 18, W - 96, text(v, 20, INK), 30));
    line(p, 48, y + 56, W - 48, y + 56, '#D9DCE1');
  });
  band(p, H - 56, 56);
  p.frames.push(frame(48, H - 40, W - 96, text('yourwebsite.com  ·  613-555-0123', 15, '#FFFFFF', 'center', 600)));
  return [p];
}

function saleFlyer(): DPage[] {
  const p = emptyPage();
  p.frames.push(
    frame(40, 56, W - 80, text('Shop name', 18, GREY, 'center', 600)),
    frame(40, 100, W - 80, text('SALE', 132, BRICK, 'center', 800), 150),
    frame(40, 262, W - 80, text('Up to 50% off', 40, INK, 'center', 700), 50),
    frame(60, 320, W - 120, text('On everything in store: say what is included', 17, GREY, 'center'), 26),
  );
  spot(p, 106, 372, 400, 220, 'A product photo here');
  [['Starts', when()], ['Ends', 'While stocks last']].forEach(([k, v], i) => {
    const x = 106 + i * 210;
    p.boxes.push(box({ text: '', x: x + 95, y: 650, w: 190, h: 64, color: '#D9DCE1', fill: '#FFFFFF' }));
    p.frames.push(frame(x + 12, 626, 166, text(k, 12, BRICK, 'center', 700)), frame(x + 12, 644, 166, text(v, 13, INK, 'center'), 26));
  });
  p.frames.push(frame(40, 720, W - 80, text('Street address  ·  Open 10 am to 8 pm  ·  613-555-0123', 13, GREY, 'center')));
  return [p];
}

function notice(): DPage[] {
  const p = emptyPage();
  band(p, 0, 110);
  p.frames.push(
    frame(48, 34, W - 96, text('NOTICE', 46, '#FFFFFF', 'left', 800), 56),
    frame(48, 150, W - 96, text('Water will be off on Tuesday', 34, INK, 'left', 700), 84),
    frame(48, 250, W - 96, text('Say what is happening, when, and what people need to do. Keep it to two or three short sentences, so it can be read in passing.', 18, '#3F4652'), 120),
  );
  [['When', `${when()}, 9 am to 1 pm`], ['Where', 'Floors 2 to 4'], ['Questions', 'Building office, 613-555-0123']].forEach(([k, v], i) => {
    const y = 420 + i * 62;
    p.boxes.push(box({ text: '', x: 66, y: y + 18, w: 8, h: 36, color: BRICK, fill: BRICK }));
    p.frames.push(frame(84, y, 160, text(k, 13, GREY, 'left', 700)), frame(84, y + 18, W - 140, text(v, 20, INK), 30));
  });
  line(p, 48, H - 90, W - 48, H - 90, '#D9DCE1');
  p.frames.push(frame(48, H - 76, W - 96, text(`Posted by the building office on ${new Date().toLocaleDateString()}`, 12, GREY)));
  return [p];
}

function lostSign(): DPage[] {
  const p = emptyPage();
  p.frames.push(
    frame(40, 36, W - 80, text('LOST', 96, BRICK, 'center', 800), 110),
    frame(40, 146, W - 80, text('Grey cat, answers to Milo', 28, INK, 'center', 700), 36),
  );
  spot(p, 126, 196, 360, 250, 'A clear photo here');
  p.frames.push(
    frame(60, 466, W - 120, text('Last seen near the park on Main Street on Sunday evening. Friendly, wears a red collar.', 16, '#3F4652', 'center'), 48),
    frame(60, 530, W - 120, text('Please call 613-555-0123', 24, INK, 'center', 700), 32),
    frame(60, 566, W - 120, text('Reward offered', 15, BRICK, 'center', 600)),
  );
  // tear-off strips: ten narrow tabs, cut along the lines, each with the number
  const top = 622, n = 10, sw = W / n;
  line(p, 0, top, W, top, INK);
  for (let i = 0; i < n; i++) {
    if (i) line(p, i * sw, top, i * sw, H);
    p.frames.push(frame(i * sw + 4, top + 54, sw - 8, text('Milo', 10, INK, 'center', 700) + text('613 555', 10, INK, 'center') + text('0123', 10, INK, 'center'), 70));
  }
  p.frames.push(frame(40, top - 22, W - 80, text('Cut along the lines so people can tear one off', 9, SOFT, 'center')));
  return [p];
}

function menu(): DPage[] {
  const p = emptyPage();
  p.frames.push(frame(48, 50, W - 96, text('Café name', 40, INK, 'center', 700), 48), frame(48, 104, W - 96, text('Menu', 18, BRICK, 'center', 600)));
  line(p, W / 2 - 40, 134, W / 2 + 40, 134, BRICK);
  const sections: [string, [string, string, string][]][] = [
    ['Breakfast', [['Eggs on toast', 'Two eggs your way, sourdough', '9.50'], ['Porridge', 'Oats, berries, honey', '7.00'], ['Pancakes', 'Maple syrup, butter', '10.50']]],
    ['Lunch', [['Soup of the day', 'With fresh bread', '8.00'], ['Chicken wrap', 'Salad, garlic sauce', '12.50'], ['Veggie bowl', 'Rice, beans, greens', '11.00']]],
    ['Drinks', [['Coffee', 'Filter or espresso', '3.00'], ['Tea', 'Black, green or herbal', '2.50'], ['Fresh juice', 'Orange or apple', '4.50']]],
  ];
  let y = 168;
  for (const [title, items] of sections) {
    p.frames.push(frame(64, y, W - 128, text(title, 20, BRICK, 'left', 700), 28));
    y += 36;
    for (const [name, what, price] of items) {
      p.frames.push(frame(64, y, W - 200, text(name, 15, INK, 'left', 600) + text(what, 12, GREY), 38), frame(W - 140, y, 76, text(price, 15, INK, 'right', 600)));
      y += 48;
    }
    y += 16;
  }
  p.frames.push(frame(48, H - 50, W - 96, text('Ask us about allergies  ·  Prices include tax', 11, GREY, 'center')));
  return [p];
}

/** A QR code as a picture (PNG), drawn here so no service is needed. */
function qrPng(data: string): string {
  /* UTF-8 text, and the quiet zone readers need */
  const qr = qrFor(data), n = qr.getModuleCount(), cell = 8, q = QUIET, c = document.createElement('canvas');
  c.width = c.height = (n + q * 2) * cell;
  const g = c.getContext('2d')!;
  g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#000000';
  for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (qr.isDark(r, k)) g.fillRect((k + q) * cell, (r + q) * cell, cell, cell);
  return c.toDataURL('image/png');
}

function workshop(): DPage[] {
  const p = emptyPage();
  p.boxes.push(box({ text: '', x: W / 2, y: 170, w: W, h: 340, color: TINT, fill: TINT }));
  p.frames.push(
    frame(48, 60, W - 96, text('Free workshop', 16, BRICK, 'left', 700)),
    frame(48, 88, W - 96, text('Getting started with spreadsheets', 40, INK, 'left', 700), 100),
    frame(48, 200, W - 160, text('Two hours, hands on, for complete beginners. Bring a laptop if you have one.', 17, '#3F4652'), 50),
  );
  [['Date', when()], ['Time', '6 pm to 8 pm'], ['Place', 'Community centre, room 2']].forEach(([k, v], i) => {
    const y = 380 + i * 54;
    p.frames.push(frame(48, y, 100, text(k, 13, GREY, 'left', 700)), frame(150, y - 3, 260, text(v, 18, INK), 28));
    line(p, 48, y + 36, 410, y + 36, '#D9DCE1');
  });
  const qs = 150, qx = W - 48 - qs, qy = 372;
  p.pics.push({ id: id('P:'), x: qx, y: qy, w: qs, h: qs, src: qrPng('https://example.com/sign-up') });
  p.frames.push(frame(qx - 10, qy + qs + 8, qs + 20, text('Scan to sign up', 13, INK, 'center', 600)), frame(qx - 20, qy + qs + 28, qs + 40, text('Change the link: Edit › Add QR code', 9, SOFT, 'center'), 26));
  p.frames.push(frame(48, 610, W - 96, text('What you will learn', 18, INK, 'left', 700)));
  ['Typing in cells, and simple sums', 'Sorting and filtering a list', 'Making a chart in one click'].forEach((s, i) => {
    p.boxes.push(box({ text: String(i + 1), shape: 'circle', x: 60, y: 652 + i * 32, w: 22, h: 22, color: BRICK, fill: TINT, fs: 11 }));
    p.frames.push(frame(82, 643 + i * 32, W - 140, text(s, 15, '#3F4652')));
  });
  return [p];
}

/** Ten cards 3.5 by 2 inches, two across and five down, the layout of the common business card sheets (Avery 5371). */
function businessCards(): DPage[] {
  const p = emptyPage(), cw = 252, ch = 144, left = 54, top = 36;
  for (let r = 0; r < 5; r++) for (let c = 0; c < 2; c++) {
    const x = left + c * cw, y = top + r * ch;
    p.boxes.push(box({ text: '', x: x + cw / 2, y: y + ch / 2, w: cw, h: ch, color: '#E3E5E9' }));
    p.boxes.push(box({ text: '', x: x + 20, y: y + ch / 2, w: 6, h: ch - 48, color: BRICK, fill: BRICK }));
    p.frames.push(
      frame(x + 34, y + 26, cw - 50, text('Your Name', 17, INK, 'left', 700), 22),
      frame(x + 34, y + 48, cw - 50, text('Job title', 11, BRICK, 'left', 600)),
      frame(x + 34, y + 80, cw - 50, text('613-555-0123', 10, '#3F4652') + text('name@example.com', 10, '#3F4652') + text('example.com', 10, '#3F4652'), 46),
    );
  }
  return [p];
}

/** A card folded in half: page 1 is the outside (back on the left, front on the right), page 2 the inside. Print both
 *  sides, flipping on the short edge, then fold. */
function foldedCard(): DPage[] {
  const L = H, S = W, out = emptyPage(), inside = emptyPage(), half = L / 2;
  for (const pg of [out, inside]) line(pg, half, 0, half, S, '#E3E5E9');
  out.boxes.push(box({ text: '', x: half + half / 2, y: S / 2, w: half - 60, h: S - 60, color: TINT, fill: TINT }));
  out.frames.push(
    frame(half + 50, 230, half - 100, text('Thank you', 48, BRICK, 'center', 700), 60),
    frame(half + 50, 300, half - 100, text('for everything', 18, GREY, 'center')),
    frame(60, S - 80, half - 120, text('Made with care', 10, SOFT, 'center')),
  );
  inside.frames.push(
    frame(half + 50, 120, half - 100, text('Dear Name,', 20, INK, 'left', 600), 28),
    frame(half + 50, 170, half - 100, text('Write your message here. A few warm lines are plenty: what they did, and what it meant to you.', 16, '#3F4652'), 160),
    frame(half + 50, 420, half - 100, text('With thanks,', 16, '#3F4652')),
    frame(half + 50, 446, half - 100, text('Your name', 20, BRICK, 'left', 600), 28),
  );
  return [out, inside];
}

export const POSTERS = {
  'poster-event': { make: eventPoster, size: LETTER, name: 'Event poster' },
  'flyer-sale': { make: saleFlyer, size: LETTER, name: 'Sale flyer' },
  'notice': { make: notice, size: LETTER, name: 'Notice' },
  'lost-sign': { make: lostSign, size: LETTER, name: 'Lost sign' },
  'menu': { make: menu, size: LETTER, name: 'Menu' },
  'workshop': { make: workshop, size: LETTER, name: 'Workshop flyer' },
  'business-cards': { make: businessCards, size: LETTER, name: 'Business cards' },
  'folded-card': { make: foldedCard, size: { w: H, h: W }, name: 'Folded card' },
} as const;
