// Gathers qa-out/*.json (cdp outputs) and qa-out/checks.jsonl (pwsh checks) into a table, a summary and annotations.
import { readFileSync, readdirSync, writeFileSync, existsSync, appendFileSync } from 'node:fs';
const dir = 'qa-out'; const rows = [];
if (existsSync(dir + '/checks.jsonl')) for (const l of readFileSync(dir + '/checks.jsonl', 'utf8').split(/\r?\n/)) if (l.trim()) { try { rows.push(JSON.parse(l.replace(/^﻿/, ''))); } catch { rows.push({ name: 'bad-line', status: 'ERR', detail: l.slice(0, 200) }); } }
for (const f of readdirSync(dir).filter(f => f.endsWith('.json')).sort()) {
  const raw = readFileSync(dir + '/' + f, 'utf8').replace(/^﻿/, '').trim(); let st = 'PASS', detail = raw;
  let j = null; try { j = JSON.parse(raw.split(/\r?\n/).filter(Boolean).at(-1)); } catch { }
  if (!j) st = 'ERR';
  else if (j.threw) st = 'FAIL';
  else { const o = j.out || {}; const s = JSON.stringify(o); if (j.errors || (o.problems && o.problems.some(p => p.errors)) || /"errors":\[/.test(s) || /OPENED":"NOTHING|STILL_RUNNING|"bad":/.test(s)) st = 'FAIL'; }
  rows.push({ name: f.replace(/\.json$/, ''), status: st, detail: (j ? JSON.stringify(j) : raw) });
}
const table = ['| test | result | detail |', '|---|---|---|', ...rows.map(r => `| ${r.name} | ${r.status} | ${String(r.detail).replace(/\|/g, '/').replace(/\s+/g, ' ').slice(0, 160)} |`)].join('\n');
const counts = rows.reduce((a, r) => (a[r.status] = (a[r.status] || 0) + 1, a), {});
const summary = `## PDFBrick desktop QA (release build)\n${JSON.stringify(counts)}\n\n${table}\n`;
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
for (const r of rows.filter(r => r.status !== 'PASS' && r.status !== 'INFO')) console.log(`::error title=${r.name}::${r.status} ${String(r.detail).replace(/\s+/g, ' ').slice(0, 900)}`);
writeFileSync(dir + '/summary.md', summary.slice(0, 65000));
writeFileSync(dir + '/full.txt', rows.map(r => `### ${r.name} [${r.status}]\n${r.detail}`).join('\n\n'));
console.log(summary.slice(0, 3000));
