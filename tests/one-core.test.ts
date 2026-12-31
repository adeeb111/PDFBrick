// One core for every edition (Windows, Linux, PDFBrick Web, the Raspberry Pi, the kit): a change to it reaches them all.
// This holds what makes that true. docs/ARCHITECTURE.md, "One core, every edition".
import { expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { posix } from 'node:path';

const list = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap(e => (e.name === 'dist' || e.name === 'node_modules' ? [] : e.isDirectory() ? list(`${d}/${e.name}`) : e.name.endsWith('.ts') ? [`${d}/${e.name}`] : []));
/** The files a file uses; one it only takes types from is not used when it runs. */
const uses = (f: string) => [...readFileSync(f, 'utf8').matchAll(/(?:^|\n)(?:import|export)\s+(?!type\b)(?:[^'";]*?\sfrom\s+)?['"](\.[^'"]+)['"]|import\(\s*['"](\.[^'"]+)['"]\s*\)(?!\.\w+[;,)\]>])/g)]
  .map(m => posix.normalize(posix.join(posix.dirname(f), m[1] ?? m[2])));

const CORE = ['bricks', 'core', 'database', 'engine', 'formats', 'i18n', 'inspect', 'packets', 'paper', 'print', 'publish', 'rebuild', 'research', 'rights', 'scan', 'secure', 'text'];
const WINDOW = /^src\/(?:app|ui|workspaces|mobile|onboard|phone)\/|^pi\//;
/** Core files that still reach into the window. Taken off this list as each is put right; never added to. */
const STILL = new Set<string>([
  'src/core/madefrom.ts',
  'src/formats/markdown-window.ts',
  'src/formats/open-more.ts',
  'src/formats/open.ts',
  'src/formats/passport.ts',
  'src/formats/to-markdown.ts',
  'src/formats/viewer.ts',
  'src/inspect/receipt-view.ts',
  'src/print/build.ts',
  'src/print/native.ts',
  'src/publish/build.ts',
  'src/publish/make.ts',
  'src/rebuild/run.ts',
  'src/rights/client.ts',
  'src/secure/redact-hold.ts',
  'src/text/line-eye.ts',
  'src/text/missing.ts',
  'src/text/page-text.ts',
  'src/text/pdf-lines.ts',
]);

it('the core does not use the window, so every edition can use the core', () => {
  const reach = CORE.flatMap(d => list(`src/${d}`)).filter(f => uses(f).some(u => WINDOW.test(u)));
  expect(reach.filter(f => !STILL.has(f)), 'put what these need into the core, or hand it to them').toEqual([]);
  expect([...STILL].filter(f => !reach.includes(f)), 'these are right now: take them off STILL').toEqual([]);
});

it('shared code never asks which edition it is in, and uses nothing of one edition', () => {
  const all = list('src');
  expect(all.filter(f => uses(f).some(u => /^pi\//.test(u)))).toEqual([]);
  expect(all.filter(f => /classList\.contains\('pi'\)/.test(readFileSync(f, 'utf8'))), 'say it in src/core/edition.ts').toEqual([]);
});

it('an edition holds no copy of a shared file', () => {
  const said = (f: string) => new Set(readFileSync(f, 'utf8').split(/\r?\n/).map(l => l.trim()).filter(l => l.length > 60 && !/^(?:\/\/|\/?\*|import )/.test(l)));
  const own = [...list('pi'), ...list('kit/src')].flatMap(f => [...said(f)].map(l => [l, f] as const)), shared = new Map(list('src').flatMap(f => [...said(f)].map(l => [l, f] as const)));
  /* (a line or two alike is chance; five from one file are a copy) */
  const alike = new Map<string, number>(); for (const [l, f] of own) if (shared.has(l)) { const k = `${f} and ${shared.get(l)}`; alike.set(k, (alike.get(k) ?? 0) + 1); }
  expect([...alike].filter(([, n]) => n >= 5), 'use the shared one').toEqual([]);
});
