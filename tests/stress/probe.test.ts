// @vitest-environment happy-dom
import { it, vi } from 'vitest';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
vi.mock('../../src/app/state', () => ({ state: { prefs: {} }, renderer: {}, controller: { list: () => [] }, refresh: () => {} }));
import { corpus } from './corpus';
import { respond, type Reply } from '../../src/agent/chat';
import { packDocs, linuxDocs } from '../../src/agent/packs';

const show = (r: Reply) => r.kind === 'answer' ? `ANSWER ${r.cites.map(c => c.name).slice(0, 2).join(',')} :: ${r.text.slice(0, 80)}` : r.kind === 'none' || r.kind === 'say' ? `${r.kind.toUpperCase()} ${r.text.slice(0, 60)}` : r.kind === 'files' ? `FILES ${r.files.length} ${r.files.slice(0, 2).map(f => f.name).join(',')}` : r.kind === 'sum' ? `SUM ${JSON.stringify(r.totals)} n=${r.rows.length}` : r.kind === 'plan' ? `PLAN ${r.steps.map(s => s.step).join('+')} files=${r.files.length} q=${r.questions[0] ?? ''}` : r.kind === 'calc' ? `CALC ${r.formula}=${r.result}` : `${r.kind.toUpperCase()} ${JSON.stringify(r).slice(0, 80)}`;

it('probe', async () => {
  const docs = corpus(2000);
  const linux = existsSync('src-tauri/resources/packs/linux.json') ? linuxDocs(JSON.parse(readFileSync('src-tauri/resources/packs/linux.json', 'utf8'))) : [];
  const base = await packDocs();
  const packs = async () => [...base, ...linux];
  const Q = [
    // known
    'how many vacation days do we get?', 'how many vacaton days do we get', 'VACATION DAYS', 'where do staff park?', 'when does the office lease end?', 'what is the monthly rent?', 'what is the guest wifi called?', 'wifi password',
    'how much did we pay Acme in March 2026?', 'all invoices from Globex over $9,000', 'show me the contracts with Initech', 'find the server migration report', 'how much did the network upgrade cost?',
    // pdfbrick / guides / linux
    'how do I compress a pdf?', 'what is PDF/A?', 'why is my pdf so big', 'how do I extract a tar file', 'linux command to count lines in a file', 'how to see disk space on linux',
    // unknown — should say so
    'what is the capital of France?', 'who won the world cup in 2022?', 'what is my wife\'s birthday?', 'how tall is mount everest?', 'tell me a joke', 'xqzvt plorb', 'what is the meaning of life', 'what is the CEO\'s phone number?', 'when is the next board meeting?', 'how much is a coffee?', 'what time is it', 'is it raining today',
    // calc / act / misc
    '15% of 4,820', '1/0', '5 km to kg', '2+', 'combine all invoices from Acme over $5,000 into one pdf', 'make them searchable', '', '   ', '?', 'find (a+)*$', 'a'.repeat(5000), 'مرحبا كيف حالك', '😀😀', "'; DROP TABLE users; --",
  ];
  const lines: string[] = [];
  let worst = 0;
  for (const q of Q) {
    const t0 = performance.now();
    let out: string;
    try { out = show(await respond(q, { docs: async () => docs, attached: [], model: false, packs, now: new Date(2026, 11, 8) })); }
    catch (e) { out = `THROW ${(e as Error).message}`; }
    const ms = Math.round(performance.now() - t0); worst = Math.max(worst, ms);
    lines.push(`${String(ms).padStart(5)}ms  ${q.slice(0, 50).padEnd(50)} → ${out}`);
  }
  lines.push(`worst ${worst}ms`);
  writeFileSync('/tmp/probe.txt', lines.join('\n'));
}, 600_000);
