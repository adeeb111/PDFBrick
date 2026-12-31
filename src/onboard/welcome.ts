// The first-run welcome on the start screen: one question (what do you mostly do?) that picks a view, so the app
// opens with what that person needs first. Shown once; Skip or a pick hides it for good. Everything stays reachable
// from Settings, whatever is picked: a view only changes what comes first.
import { VIEWS, switchView, VIEW_ICON } from '../ui/views';
import { row } from '../ui/rows';
import { esc } from '../core/esc';
import { t } from '../i18n/i18n';

const KEY = 'pdfbrick.welcomed';
export const welcomed = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return true; } };
const done = () => { try { localStorage.setItem(KEY, '1'); } catch { /* not fatal */ } };

export function welcomeHtml(): string {
  if (welcomed()) return '';
  return `<section class="welcome" aria-labelledby="wl-h">
    <h1 id="wl-h">${esc(t('Welcome. What do you mostly do?'))}</h1>
    <p class="hint">${esc(t('PDFBrick puts that first. More tools can be turned on in Settings, under View and packs, and you can change this there.'))}</p>
    <div class="welcome-views" role="group" aria-label="${esc(t('Views'))}">${VIEWS.filter(v => v.id !== 'everything').map(v => `<button class="viewcard press" data-welcome="${v.id}">${row(VIEW_ICON[v.id] ?? 'everyday', v.name, v.hint)}</button>`).join('')}</div>
    <div class="welcome-foot"><button class="lnk" data-welcome-learn>${esc(t('Show me around first'))}</button><button class="lnk" data-welcome-skip>${esc(t('Skip'))}</button></div>
  </section>`;
}

export function wireWelcome(el: HTMLElement, again: () => void) {
  el.querySelector('.welcome')?.addEventListener('click', async e => {
    const el = e.target as HTMLElement;
    const id = el.closest<HTMLElement>('[data-welcome]')?.dataset.welcome;
    if (id) {
      const { state, refresh } = await import('../app/state');
      const { applyPrefs, savePrefs } = await import('../ui/settings');
      state.prefs = switchView(state.prefs, id); applyPrefs(state.prefs); savePrefs(state.prefs);
      done(); refresh('chrome'); again();
      (await import('../app/dom')).toast(t('Set up for {view}. Learn PDFBrick, at the bottom, shows the basics in a minute.', { view: VIEWS.find(v => v.id === id)?.name ?? '' }));
      return;
    }
    // the tour first: the question is still asked next time PDFBrick starts
    if (el.closest('[data-welcome-learn]')) { again(); (await import('./lessons')).openLessons(); return; }
    if (el.closest('[data-welcome-skip]')) { done(); again(); }
  });
}
