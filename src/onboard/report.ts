// Report a problem without telemetry: PDFBrick fills in a GitHub issue (version, Windows, view and packs, and the
// steps to describe) and opens it in the browser. Nothing is sent until the person presses Submit on GitHub, and the
// recent error messages go in only if they tick the box (they can contain file names).
import { esc, recentProblems } from '../app/dom';
import { state } from '../app/state';
import { kit } from '../app/kit';
import { isTauri } from '../app/native';
import { t, tn } from '../i18n/i18n';

const ISSUES = 'https://github.com/adeeb111/PDFBrick/issues/new';

export function systemLine(): string {
  const ua = navigator.userAgent, win = /Windows NT (\d+\.\d+)/.exec(ua)?.[1];
  /* phones first: an iPhone's browser says "like Mac OS X" and Android's says "Linux", so a report from PDFBrick Web on
     a phone named the wrong system (an iPad asking for the desktop site says Macintosh, with a touch screen) */
  const ipad = /Macintosh/.test(ua) && navigator.maxTouchPoints > 1;
  const os = win ? `Windows ${win === '10.0' ? '10 or 11' : win}` : /iPhone|iPod/.test(ua) ? 'iPhone' : /iPad/.test(ua) || ipad ? 'iPad'
    : /Android/.test(ua) ? 'Android' : /Mac OS X/.test(ua) ? 'macOS' : /CrOS/.test(ua) ? 'ChromeOS' : /Linux/.test(ua) ? 'Linux' : 'unknown';
  const p = state.prefs as unknown as Record<string, string>;
  const k = kit.version();
  const packs = Object.keys(p).filter(k => k.startsWith('pack') && p[k] === 'on').map(k => k.slice(4)).join(', ') || 'none';
  return `PDFBrick ${__APP_VERSION__} (${__APP_BUILD__}) · ${isTauri() ? 'desktop app' : 'browser'} · ${os} · view ${state.prefs.view} · packs ${packs} · kit ${k.kit}, format ${k.v}`;
}

/** The bug form on GitHub (.github/ISSUE_TEMPLATE/bug.yml), with the build and system filled in. */
export function issueUrl(title: string, withProblems: boolean): string {
  const q = new URLSearchParams({ template: 'bug.yml', title, system: systemLine() });
  if (withProblems && recentProblems.length) q.set('messages', recentProblems.join('\n'));
  return `${ISSUES}?${q}`;
}

export async function openLink(url: string) {
  if (isTauri()) { const { invoke } = await import('@tauri-apps/api/core'); await invoke('open_link', { url }); }
  else window.open(url, '_blank', 'noopener');
}

export function reportProblem() {
  document.querySelector('.report-wrap')?.remove();
  const wrap = document.createElement('div');
  wrap.className = 'dialog-wrap report-wrap';
  wrap.innerHTML = `<form class="dialog probrep" role="dialog" aria-modal="true" aria-labelledby="rp-h">
    <h2 id="rp-h">${t('Report a problem')}</h2>
    <p class="hint">${t('PDFBrick fills in a report on GitHub and opens it in your browser. Nothing is sent until you press Submit there.')}</p>
    <label class="lbl" for="rp-t">${t('In a few words, what went wrong?')}</label>
    <input id="rp-t" required maxlength="120" placeholder="${t('e.g. Saving a sheet as Excel loses the colours')}">
    <p class="hint rp-sys">${esc(systemLine())}</p>
    ${recentProblems.length ? `<label class="chk"><input type="checkbox" data-probs> ${tn(recentProblems.length, 'Include the last {n} error message (they can name your files)', 'Include the last {n} error messages (they can name your files)')}</label>` : ''}
    <div class="row"><button type="button" class="secondary press" data-x>${t('Cancel')}</button><button class="primary press">${t('Open the report')}</button></div>
  </form>`;
  document.body.append(wrap);
  const inp = wrap.querySelector<HTMLInputElement>('#rp-t')!; inp.focus();
  const close = () => wrap.remove();
  wrap.querySelector('[data-x]')!.addEventListener('click', close);
  wrap.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
  wrap.querySelector('form')!.addEventListener('submit', async e => {
    e.preventDefault();
    const url = issueUrl(inp.value.trim(), !!wrap.querySelector<HTMLInputElement>('[data-probs]')?.checked);
    close();
    try { await openLink(url); } catch (err) { (await import('../app/dom')).toast(String(err), 'bad'); }
  });
}
