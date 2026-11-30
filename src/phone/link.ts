// Using PDFBrick on a phone: the desktop app shows a QR code that opens PDFBrick Web, which runs
// in the phone's browser. Nothing on the PC listens for connections, so Windows never asks.
import qrcode from 'qrcode-generator';

export const WEB_APP = 'https://pdfbrick.com/app/';

export function showWebLink() {
  const qr = qrcode(0, 'M'); qr.addData(WEB_APP); qr.make();
  const wrap = document.createElement('div');
  wrap.className = 'dialog-wrap';
  wrap.innerHTML = `<div class="dialog wide phone" role="dialog" aria-modal="true" aria-label="PDFBrick on your phone"><h2>PDFBrick on your phone</h2>
    <p class="hint">Scan this with your phone's camera. PDFBrick opens in the phone's browser: scan paper, sign and make PDFs there, then send them here with the phone's Share button (Quick Share, AirDrop, email).</p>
    <div class="qr">${qr.createSvgTag({ cellSize: 5, margin: 2, scalable: true })}</div>
    <p class="hint">Or type it in the phone's browser: <b class="weblink" style="user-select:all">pdfbrick.com/app</b> <button class="lnk" data-copy>Copy link</button></p>
    <p class="hint">Tip: choose Add to Home Screen on the phone, and PDFBrick works there even offline. Files stay on the phone; nothing is uploaded.</p>
    <div class="row"><button class="primary press" data-x>Done</button></div></div>`;
  document.body.append(wrap);
  const close = () => wrap.remove();
  wrap.querySelector('[data-x]')!.addEventListener('click', close);
  wrap.querySelector('[data-copy]')!.addEventListener('click', async () => { try { await navigator.clipboard.writeText(WEB_APP); (await import('../app/dom')).toast('Link copied.'); } catch { /* the link is there to select */ } });
  wrap.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
  wrap.addEventListener('click', e => { if (e.target === wrap) close(); });
  wrap.querySelector<HTMLElement>('[data-x]')!.focus();
}
