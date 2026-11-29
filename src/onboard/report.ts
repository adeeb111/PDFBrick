// Report a problem without telemetry: PDFBrick fills in a GitHub issue (version, Windows, view and packs, and the
// steps to describe) and opens it in the browser. Nothing is sent until the person presses Submit on GitHub, and the
// recent error messages go in only if they tick the box (they can contain file names).
import { esc, recentProblems } from '../app/dom';
import { state } from '../app/state';
import { isTauri } from '../app/native';

const ISSUES = 'https://github.com/adeeb111/PDFBrick/issues/new';

export function systemLine(): string {
  const ua = navigator.userAgent, win = /Windows NT (\d+\.\d+)/.exec(ua)?.[1];
  const os = win ? `Windows ${win === '10.0' ? '10 or 11' : win}` : /Mac OS X/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : 'unknown';
  const p = state.prefs as unknown as Record<string, string>;
  const packs = Object.keys(p).filter(k => k.startsWith('pack') && p[k] === 'on').map(k => k.slice(4)).join(', ') || 'none';
  return `PDFBrick ${__APP_VERSION__} · ${isTauri() ? 'desktop app' : 'browser'} · ${os} · view ${state.prefs.view} · packs ${packs}`;
}

export function issueUrl(title: string, withProblems: boolean): string {
  const body = ['**What did you do?**', '', '', '**What did you expect?**', '', '', '**What happened?**', '', '',
    '---', systemLine(), ...(withProblems && recentProblems.length ? ['', 'Recent messages:', '```', ...recentProblems, '```'] : []),
    '', '_Please do not attach customer or private documents._'].join('\n');
  return `${ISSUES}?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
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
    <h2 id="rp-h">Report a problem</h2>
    <p class="hint">PDFBrick fills in a report on GitHub and opens it in your browser. Nothing is sent until you press Submit there.</p>
    <label class="lbl" for="rp-t">In a few words, what went wrong?</label>
    <input id="rp-t" required maxlength="120" placeholder="e.g. Saving a sheet as Excel loses the colours">
    <p class="hint rp-sys">${esc(systemLine())}</p>
    ${recentProblems.length ? `<label class="chk"><input type="checkbox" data-probs> Include the last ${recentProblems.length} error message${recentProblems.length === 1 ? '' : 's'} (they can name your files)</label>` : ''}
    <div class="row"><button type="button" class="secondary press" data-x>Cancel</button><button class="primary press">Open the report</button></div>
  </form>`;
  document.body.append(wrap);
  const t = wrap.querySelector<HTMLInputElement>('#rp-t')!; t.focus();
  const close = () => wrap.remove();
  wrap.querySelector('[data-x]')!.addEventListener('click', close);
  wrap.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
  wrap.querySelector('form')!.addEventListener('submit', async e => {
    e.preventDefault();
    const url = issueUrl(t.value.trim(), !!wrap.querySelector<HTMLInputElement>('[data-probs]')?.checked);
    close();
    try { await openLink(url); } catch (err) { (await import('../app/dom')).toast(String(err), 'bad'); }
  });
}
