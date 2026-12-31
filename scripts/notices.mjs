// Rewrites sbom.cdx.json (npm's production packages, the Rust crates built into the desktop app, and Ask's engine), the
// package table in THIRD-PARTY-NOTICES.md, and THIRD-PARTY-LICENSES.txt with every licence text, which the Linux packages
// and the kit carry. Run `npm run notices` after changing dependencies (npm ci and cargo fetch first: it asks the network
// for nothing).
import { execSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

// packages whose package.json names no licence: the licence their own LICENSE file grants
const KNOWN = { jstat: 'MIT' };
// crates that bring no text of their licence: the crate of the same authors and licence that does
const SAME = { 'alloc-stdlib': 'alloc-no-stdlib', selectors: 'cssparser' };

/* each licence text once, with everything it is the text of */
const byText = new Map();
const MIT = readFileSync('vendor/mindbot/LICENSE', 'utf8').replace(/\r\n/g, '\n').replace(/^[\s\S]*?(?=Permission is hereby)/, '').trim();
function texts(name, version, lic, dir, author, from) {
  if (!existsSync(dir)) throw new Error(`${name} is not here (${dir}): npm ci, or cargo fetch in src-tauri`);
  const files = readdirSync(dir).filter(f => /^(licen[cs]e|copying|copyright|notice|unlicense)/i.test(f) && statSync(join(dir, f)).isFile()).sort();
  let l = files.map(f => readFileSync(join(dir, f), 'utf8').replace(/\r\n/g, '\n').replace(/[ \t]+$/gm, '').trim()).filter(Boolean);
  /* (a package that names its licence and brings no text of it) */
  if (!l.length) l = [`${lic}, as the package says${author ? `. By ${String(author).replace(/\s*<[^>]*>/g, '')}` : ''}${from ? `. ${from}` : ''}${/\bMIT\b/.test(lic) ? `\n\n${MIT}` : ''}`];
  for (const x of l) byText.set(x, [...(byText.get(x) ?? []), `${name} ${version} (${lic})`]);
}

const sbom = execSync('npm sbom --sbom-format cyclonedx --omit dev', { encoding: 'utf8', maxBuffer: 1 << 26, shell: true });
const list = JSON.parse(sbom);
const rows = list.components.map(c => {
  const name = (c.group ? `${c.group}/` : '') + c.name;
  const lic = (c.licenses ?? []).map(l => l.expression ?? l.license?.id ?? l.license?.name).filter(Boolean).join(' OR ') || KNOWN[name];
  if (!lic) throw new Error(`${name} names no licence: add it to KNOWN in scripts/notices.mjs from its LICENSE file`);
  if (!c.licenses?.length) c.licenses = [{ license: { id: lic } }];
  texts(name, c.version, lic, c.properties?.find(p => p.name === 'cdx:npm:package:path')?.value ?? `node_modules/${name}`, c.author, c.externalReferences?.find(r => r.type === 'vcs')?.url);
  return `| ${name} | ${c.version} | ${lic} |`;
}).sort((a, b) => a.localeCompare(b, 'en'));
/* the crates built into the app, on each system it is made for: not those only used to build or test it */
const crates = new Map();
for (const target of ['x86_64-unknown-linux-gnu', 'aarch64-unknown-linux-gnu', 'x86_64-pc-windows-msvc']) {
  const m = JSON.parse(execSync(`cargo metadata --locked --offline --format-version 1 --filter-platform ${target}`, { cwd: 'src-tauri', encoding: 'utf8', maxBuffer: 1 << 28 }));
  const nodes = new Map(m.resolve.nodes.map(n => [n.id, n])), packs = new Map(m.packages.map(p => [p.id, p])), todo = [m.resolve.root], seen = new Set();
  while (todo.length) { const id = todo.pop(); if (seen.has(id)) continue; seen.add(id); if (id !== m.resolve.root) crates.set(id, packs.get(id)); todo.push(...nodes.get(id).deps.filter(d => d.dep_kinds.some(k => k.kind === null)).map(d => d.pkg)); }
}
for (const p of [...crates.values()].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : a.version < b.version ? -1 : 1))) {
  if (!p.license) throw new Error(`the crate ${p.name} names no licence`);
  const lic = p.license.replace(/\s*\/\s*/g, ' OR ');
  const same = SAME[p.name] && [...crates.values()].find(x => x.name === SAME[p.name]);
  texts(p.name, p.version, lic, dirname((same || p).manifest_path), p.authors.join(', '), p.repository);
  list.components.push({ 'bom-ref': `cargo:${p.name}@${p.version}`, type: 'library', name: p.name, version: p.version, scope: 'required', purl: `pkg:cargo/${p.name}@${p.version}`, licenses: [{ expression: lic }] });
}
/* the engine Ask uses, brought in whole (vendor/): its licence, and the notices of the data in it */
for (const f of ['LICENSE', 'THIRD-PARTY-NOTICES.md']) byText.set(readFileSync(`vendor/mindbot/${f}`, 'utf8').replace(/\r\n/g, '\n').trim(), [f === 'LICENSE' ? 'MindBot, the engine of Ask (MIT)' : 'The word tables and other data in MindBot: FrameNet (CC BY 3.0), WordNet 3.0 and the rest named here']);
list.components.push({ 'bom-ref': 'vendor:mindbot', type: 'library', name: 'mindbot', version: JSON.parse(readFileSync('vendor/mindbot/package.json', 'utf8')).version, scope: 'required', licenses: [{ expression: 'MIT' }] });
Object.assign(list.metadata.component, { type: 'application', name: 'pdfbrick' });
/* written only now: a package without a licence stops before either file changes */
writeFileSync('sbom.cdx.json', JSON.stringify(list, null, 2) + '\n');
const md = readFileSync('THIRD-PARTY-NOTICES.md', 'utf8').replace(/\r\n/g, '\n');
const start = md.indexOf('| --- | --- | --- |\n') + '| --- | --- | --- |\n'.length, end = md.indexOf('\n## ', start);
const line = '='.repeat(80);
writeFileSync('THIRD-PARTY-LICENSES.txt', `The licences of the programs and data of others in PDFBrick, each text once, under what it is the licence of.
What else is in it (fonts, photo decoders, models): THIRD-PARTY-NOTICES.md. Made by npm run notices.\n${[...byText].map(([text, of]) => `\n${line}\n${of.join('\n')}\n${line}\n\n${text}\n`).join('')}`);
writeFileSync('THIRD-PARTY-NOTICES.md', md.slice(0, start) + rows.join('\n') + '\n' + md.slice(end));
console.log(`${rows.length} packages and ${crates.size} crates listed, ${byText.size} licence texts`);
