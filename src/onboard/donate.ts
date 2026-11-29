// Donate, as AdeeboMeter does it (Adeeb 2026-11-29): a heart, one honest line, PayPal amounts in Canadian dollars and
// "stays free either way". No guilt, no counters, no reminders. The link opens in the browser; PDFBrick sends nothing.
import { openLink } from './report';

const PAYPAL = 'https://paypal.me/adeeb1111';
const AMOUNTS: [string, string][] = [['5', 'A coffee'], ['10', 'A thank-you'], ['20', 'Fuel a feature'], ['50', 'Champion']];
export const HEART = '<svg class="heart" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5s-7.5-4.4-7.5-10.1A4.4 4.4 0 0 1 12 7.6a4.4 4.4 0 0 1 7.5 2.8c0 5.7-7.5 10.1-7.5 10.1z"/></svg>';

export function openDonate() {
  document.querySelector('.donate-wrap')?.remove();
  const wrap = document.createElement('div');
  wrap.className = 'dialog-wrap donate-wrap';
  wrap.innerHTML = `<div class="dialog donatedlg" role="dialog" aria-modal="true" aria-labelledby="dn-h">
    <div class="dn-top">${HEART}<h2 id="dn-h">Donate</h2></div>
    <p>To cover the cost to keep PDFBrick free and running.</p>
    <div class="dn-amts">${AMOUNTS.map(([a, w]) => `<button class="dn-amt press" data-amt="${a}"><b>$${a}</b><span>${w}</span></button>`).join('')}
      <button class="dn-amt dn-other press" data-amt=""><b>Other</b><span>Your amount</span></button></div>
    <p class="hint">Through PayPal, in Canadian dollars. PDFBrick stays free either way.</p>
    <div class="dn-fail" role="alert" hidden><p></p><button class="secondary press" data-copy>Copy link</button></div>
    <div class="row"><button class="secondary press" data-x>Close</button></div>
  </div>`;
  document.body.append(wrap);
  const close = () => { wrap.remove(); removeEventListener('keydown', key, true); };
  const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); close(); } };
  addEventListener('keydown', key, true);
  wrap.addEventListener('click', e => {
    const t = e.target as HTMLElement;
    if (t === wrap || t.closest('[data-x]')) { close(); return; }
    if (t.closest('[data-copy]')) {
      const url = wrap.dataset.url ?? PAYPAL;
      void navigator.clipboard?.writeText(url).then(() => { fail.querySelector('p')!.textContent = 'Link copied. Paste it into your browser.'; }, () => { fail.querySelector('p')!.textContent = url; });
      return;
    }
    const b = t.closest<HTMLButtonElement>('[data-amt]');
    if (!b || b.disabled) return;
    // the card closes only once the browser has opened; if it could not, it says so and offers the link instead
    const url = b.dataset.amt ? `${PAYPAL}/${b.dataset.amt}CAD` : PAYPAL;
    wrap.dataset.url = url;
    amts.forEach(x => { x.disabled = true; });
    fail.hidden = true;
    void openLink(url).then(close, (e: unknown) => {
      amts.forEach(x => { x.disabled = false; });
      const why = String(e instanceof Error ? e.message : e ?? '').replace(/^The browser could not be opened:?\s*/i, '').replace(/\.$/, '');
      fail.querySelector('p')!.textContent = `The browser could not be opened${why ? ` (${why})` : ''}. Try again, or copy the link and paste it into your browser.`;
      fail.hidden = false;
      b.focus();
    });
  });
  const fail = wrap.querySelector<HTMLElement>('.dn-fail')!, amts = [...wrap.querySelectorAll<HTMLButtonElement>('[data-amt]')];
  wrap.querySelector<HTMLElement>('[data-amt="10"]')!.focus();
}
