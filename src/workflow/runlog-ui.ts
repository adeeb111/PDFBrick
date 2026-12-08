// The Run log's window (Workflow Studio ▸ Run log).
import { esc, download } from '../app/dom';
import { ask } from '../app/form';
import { runLog, runLogCsv, clearRunLog, MAX } from './runlog';
import { t, currentLang } from '../i18n/i18n';

const SHOWN = 300;

export function showRunLog() {
  const list = runLog(), num = (n: number) => n.toLocaleString(currentLang()), opener = document.activeElement as HTMLElement | null;
  const wrap = document.createElement('div');
  wrap.className = 'dialog-wrap';
  wrap.innerHTML = `<div class="dialog runlog" role="dialog" aria-modal="true" aria-labelledby="rl-h"><h2 id="rl-h">${esc(t('Run log'))}</h2>
    <p class="hint">${esc(t('Every file a workflow handled here or in a watched folder, newest first (the last {n}). Runs from the command line have their own report.', { n: num(MAX) }))}${list.length > SHOWN ? ` ${esc(t('The newest {m} of {n} are shown; the CSV has them all.', { m: num(SHOWN), n: num(list.length) }))}` : ''}</p>
    ${list.length ? `<div class="rl-scroll" tabindex="0"><table><thead><tr>${[t('When'), t('Workflow'), t('File'), t('Result'), t('Made')].map(h => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead><tbody>${list.slice(0, SHOWN).map(e => `<tr class="${e.ok ? '' : 'bad'}"><td>${esc(new Date(e.at).toLocaleString(currentLang()))}</td><td dir="auto">${esc(e.flow)}</td><td><span dir="auto">${esc(e.file)}</span>${e.source === 'watch' ? ` <small>${esc(t('(watched)'))}</small>` : ''}${e.from ? `<small class="rl-at" dir="auto">${esc(e.from)}</small>` : ''}</td><td>${esc(e.result)}${e.notes ? `<small class="rl-at">${esc(e.notes)}</small>` : ''}</td><td><span dir="auto">${esc(e.outputs.join(', '))}</span>${e.outputs.length && e.to ? `<small class="rl-at" dir="auto">${esc(e.to)}</small>` : ''}</td></tr>`).join('')}</tbody></table></div>` : `<p>${esc(t('Nothing has run yet.'))}</p>`}
    <div class="row rl-actions"><button class="secondary press" data-clear ${list.length ? '' : 'disabled'}>${esc(t('Clear'))}</button><div class="spacer"></div><button class="secondary press" data-csv ${list.length ? '' : 'disabled'}>${esc(t('Save as CSV'))}</button><button class="primary press" data-x>${esc(t('Close'))}</button></div></div>`;
  document.body.append(wrap);
  const close = () => { wrap.remove(); if (opener?.isConnected) opener.focus(); };
  wrap.addEventListener('click', e => {
    const tg = e.target as HTMLElement;
    if (tg === wrap || tg.closest('[data-x]')) close();
    if (tg.closest('[data-csv]')) download(`PDFBrick run log ${new Date().toLocaleDateString('sv')}.csv`, new TextEncoder().encode('﻿' + runLogCsv()), 'text/csv');
    if (tg.closest('[data-clear]')) void ask(t('Clear the run log?')).then(yes => { if (yes) { clearRunLog(); close(); showRunLog(); } });
  });
  wrap.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } });
  wrap.querySelector<HTMLElement>('[data-x]')?.focus();
}
