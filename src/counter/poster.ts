// The poster for the counter: one sheet with the code to scan, and a second code that joins the shop's Wi-Fi. Drawn as a
// picture, so every language's letters join as they should, then sent to Print Studio.
import qrcode from 'qrcode-generator';
import { wordsIn, type Lang } from '../i18n/i18n';
import type { ShopSettings } from './orders';

/** What a phone's camera reads as a Wi-Fi network to join. */
export const wifiCode = (name: string, key: string) => { const q = (s: string) => s.replace(/([\\;,:"])/g, '\\$1'); return `WIFI:T:${key ? 'WPA' : 'nopass'};S:${q(name)};${key ? `P:${q(key)};` : ''};`; };
const NAME = 'Print counter poster', W = 1654, H = 2339, INK = '#16181D', GREY = '#55595F', FONT = '"Inter Variable", "Noto Sans Bengali", "Nirmala UI", "Segoe UI", "Microsoft YaHei", sans-serif';

export async function drawPoster(s: ShopSettings, code: QRCode): Promise<HTMLCanvasElement> {
  const t = await wordsIn(s.lang as Lang), en = await wordsIn('en'), c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d')!;
  await document.fonts?.load(`700 100px ${FONT}`).catch(() => {}); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.textAlign = 'center'; g.textBaseline = 'alphabetic'; if (s.lang === 'ar') g.direction = 'rtl';
  const text = (x: number, y: number, words: string, size: number, weight: number, most: number, colour = INK) => { let k = size; do { g.font = `${weight} ${k}px ${FONT}`; k -= 2; } while (g.measureText(words).width > most && k > 24); g.fillStyle = colour; g.fillText(words, x, y); };
  const draw = (q: QRCode, x: number, y: number, size: number) => { const n = q.getModuleCount(), m = Math.floor(size / n), o = Math.floor((size - m * n) / 2); g.fillStyle = INK; for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (q.isDark(r, k)) g.fillRect(x + o + k * m, y + o + r * m, m, m); };
  text(W / 2, 190, s.name, 58, 500, 1400, GREY); text(W / 2, 340, t('Print from your phone'), 128, 700, 1450); if (s.lang !== 'en') text(W / 2, 440, en('Print from your phone'), 58, 500, 1400, GREY);
  const wifi = !!s.wifi, size = wifi ? 760 : 900, top = 560;
  g.strokeStyle = INK; g.lineWidth = 6; const frame = (x: number, y: number, k: number) => { g.beginPath(); g.roundRect(x - 48, y - 48, k + 96, k + 96, 48); g.stroke(); };
  if (wifi) {
    const w = qrcode(0, 'M'), key = s.wifiKey; w.addData(wifiCode(s.wifi, key), 'Byte'); w.make();
    draw(w, 170, top + 190, 380); text(360, top + 90, `1  ${t('Join the Wi-Fi')}`, 56, 700, 520); text(360, top + 660, s.wifi, 46, 700, 520); if (key) text(360, top + 725, key, 42, 500, 520, GREY);
    draw(code, 780, top + 160, size - 60); frame(780, top + 160, size - 60); text(780 + (size - 60) / 2, top + 60, `2  ${t('Scan, send')}`, 56, 700, 760); text(W / 2, top + 1130, `3  ${t('Pay, collect')}`, 72, 700, 1400);
  } else { draw(code, (W - size) / 2, top, size); frame((W - size) / 2, top, size); text(W / 2, top + size + 200, `${t('Scan, send')}  ·  ${t('Pay, collect')}`, 72, 700, 1400); }
  text(W / 2, H - 290, t('Your file goes only to this shop\'s PC'), 46, 500, 1400, GREY); text(W / 2, H - 170, 'PDFBrick', 44, 700, 600, GREY);
  return c;
}
export async function printPoster(s: ShopSettings, code: QRCode) {
  const c = await drawPoster(s, code), b = await new Promise<Blob | null>(ok => c.toBlob(ok, 'image/png')); if (!b) throw new Error('canvas');
  const { PDFDocument } = await import('pdf-lib'), d = await PDFDocument.create(), im = await d.embedPng(new Uint8Array(await b.arrayBuffer())), p = d.addPage([595.28, 841.89]); p.drawImage(im, { x: 0, y: 0, width: 595.28, height: 841.89 }); d.setTitle(NAME);
  await (await import('../app/print')).printBytes(`${NAME}.pdf`, await d.save());
}
