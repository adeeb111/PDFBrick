// A comparison as a report to keep or send: one self-contained HTML page with, for each file against the base, how
// many lines changed and every changed line side by side (words that differ marked). Opens in any browser; prints.
import { lineRows, tally, type Options } from './linediff';
import { t, tn, currentLang } from '../i18n/i18n';

/* the report reads right to left in Arabic, as the app does */
const RTL_LANGS = new Set(['ar']);

const LISTED = 5000;
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

export function compareReport(files: { name: string; lines: string[] }[], base: number, opts: Options, when = new Date(), cut: string[] = []): string {
  const B = files[base];
  const sections = files.map((f, i) => ({ f, i })).filter(x => x.i !== base).map(({ f }) => {
    const rows = lineRows(B.lines, f.lines, opts), c = tally(rows), diff = c.added + c.removed + c.changed;
    /* (at most 5,000 changed lines are written; the summary then says only the first were) */
    const changedRows = rows.filter(r => r.k !== 'same'), more = changedRows.length > LISTED;
    const body = changedRows.slice(0, LISTED).map(r => {
      if (r.k === 'chg') {
        const a = r.words.filter(w => w.k !== 'add').map(w => w.k === 'del' ? `<del>${esc(w.s)}</del>` : esc(w.s)).join('');
        const b = r.words.filter(w => w.k !== 'del').map(w => w.k === 'add' ? `<ins>${esc(w.s)}</ins>` : esc(w.s)).join('');
        return `<tr class="chg"><td class="n">${r.a.n}</td><td>${a}</td><td class="n">${r.b.n}</td><td>${b}</td></tr>`;
      }
      if (r.k === 'del') return `<tr class="del"><td class="n">${r.a.n}</td><td><del>${esc(r.a.text)}</del></td><td class="n"></td><td></td></tr>`;
      return `<tr class="add"><td class="n"></td><td></td><td class="n">${r.b.n}</td><td><ins>${esc(r.b.text)}</ins></td></tr>`;
    }).join('');
    return `<section><h2>${esc(f.name)}</h2><p class="sum">${diff ? [c.changed && tn(c.changed, '{n} changed', '{n} changed'), c.added && tn(c.added, '{n} added', '{n} added'), c.removed && tn(c.removed, '{n} removed', '{n} removed')].filter(Boolean).join(', ') + (more ? ` ${t('(first {n})', { n: LISTED.toLocaleString(currentLang()) })}` : '') : t('Same as the base')}</p>
      ${diff ? `<table><thead><tr><th></th><th>${esc(t('{name} (base)', { name: B.name }))}</th><th></th><th>${esc(f.name)}</th></tr></thead><tbody>${body}</tbody></table>` : ''}</section>`;
  }).join('');
  const how = [opts.ignoreSpace && t('spacing ignored'), opts.ignoreCase && t('case ignored')].filter(Boolean).join(', ');
  return `<!doctype html><html lang="${currentLang()}" dir="${RTL_LANGS.has(currentLang()) ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><title>${esc(t('Comparison: {name}', { name: B.name }))}</title><meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{font:14px/1.5 system-ui,"Noto Sans Arabic",sans-serif;color:#16181D;margin:32px auto;max-width:1100px;padding:0 20px}h1{font-size:20px;margin:0 0 4px}h2{font-size:16px;margin:28px 0 2px}.meta,.sum{color:#5B6270;margin:0 0 10px}
table{width:100%;border-collapse:collapse;font:12.5px/1.45 ui-monospace,Consolas,"Noto Sans Arabic",monospace;table-layout:fixed}th{text-align:start;font:600 12px system-ui,sans-serif;color:#5B6270;padding:6px;border-bottom:1px solid #D9DCE1}
td{padding:3px 6px;border-bottom:1px solid #EEF0F3;vertical-align:top;word-break:break-word}td.n{width:44px;color:#8A919E;text-align:end}td:not(.n){unicode-bidi:plaintext}tr.add{background:#EEF8F2}tr.del{background:#FCEDEB}
ins{background:#BFE6CC;text-decoration:none}.cut{padding:10px 12px;border:1px solid #E8C07A;background:#FFF6E5;border-radius:6px}del{background:#F5C2BC}@media print{body{margin:0}}</style></head><body>
<h1>${esc(t('Comparison against {name}', { name: B.name }))}</h1><p class="meta">${esc(tn(files.length - 1, '{n} file compared line by line{how}. Made by PDFBrick on {date}. Only changed lines are listed.', '{n} files compared line by line{how}. Made by PDFBrick on {date}. Only changed lines are listed.', { how: how ? `, ${how}` : '', date: when.toLocaleString(currentLang()) }))}</p>
${cut.length ? `<p class="cut"><b>${esc(t('This comparison is incomplete.'))}</b> ${cut.map(esc).join('. ')}.</p>` : ''}
${sections}</body></html>`;
}
