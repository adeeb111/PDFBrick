// What Ask PDFBrick knows of PDFBrick itself: its documents, part by part, and for every source file the note at its
// top, what it exports (with each one's note) and which files it uses. Collected when the app is built (the module
// virtual:pdfbrick-knows, vite.config.ts), so it is always of the version it ships in and nothing is kept by hand.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';

const DOCS = [['docs/ARCHITECTURE.md', 'Architecture'], ['HOW-TO-USE.md', 'How to use PDFBrick'], ['docs/THEORY-OF-EVERYTHING.md', 'How PDFBrick works'], ['README.md', 'Read me'], ['CHANGELOG.md', 'Changelog'], ['docs/1.1-INVENTORY.md', 'Office features']];
/** Files that are tables or words, with nothing to say about how the program works. */
const SKIP = /\.d\.ts$|(^|\/)(how|about|learn)\.ts$/;

const plain = s => s.replace(/Ctrl\+`/g, 'Ctrl+`​').replace(/`(?!​)([^`\n]*)`(?!​)/g, '$1').replace(/​/g, '').replace(/\*\*([^*]+)\*\*/g, '$1').replace(/(^|\s)\*([^*\n]+)\*/g, '$1$2').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/<!--[\s\S]*?-->/g, '');

/** A Markdown file as [heading, text] parts. A table's row is a line: "Windows app: … · PDFBrick Web: …". */
export function partsOf(md, log = false) {
  const out = [];
  let version = '', head = '', lines = [], cols = null, code = false;
  const end = () => { const text = plain(lines.join('\n')).replace(/\n{2,}/g, '\n').trim(); if (text) out.push([head, text]); lines = []; cols = null; };
  for (const l of md.replace(/\r/g, '').split('\n')) {
    if (/^```/.test(l)) { code = !code; continue; }
    const h = !code && /^(#{1,4})\s+(.+)$/.exec(l);
    if (h) { end(); head = plain(h[2]).replace(/\s*\{#[\w-]+\}/, ''); if (log) { if (h[1].length < 3) version = head; else head = `${version}: ${head}`; } else head = head.replace(/^[\d.]+\s+/, ''); continue; }
    /* "**Is it free?** Yes …": a part of its own */
    const q = !code && /^\*\*([^*]+[?.])\*\*\s*(.+)$/.exec(l);
    if (q) { end(); head = q[1]; lines.push(q[2]); continue; }
    if (!code && /^\s*\|/.test(l)) {
      const cells = l.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
      if (cells.every(c => /^:?-+:?$/.test(c))) continue;
      if (!cols) { cols = cells; continue; }
      lines.push(`- ${cells[0]}: ${cells.slice(1).map((c, i) => (cells.length > 2 && cols[i + 1] ? `${cols[i + 1]}: ${c}` : c)).filter(Boolean).join(' · ')}`);
      continue;
    }
    cols = null;
    /* a line that goes on from the one before is the same sentence */
    if (!code && lines.length && l.trim() && lines.at(-1).trim() && !/^\s*([-*]|\d+\.)\s/.test(l)) lines[lines.length - 1] += ` ${l.trim()}`;
    else lines.push(l);
  }
  end();
  return out;
}

const tidy = (s, most) => { const x = s.replace(/\s*\(Adeeb[^)]*\)/g, '').replace(/\s+/g, ' ').trim(); return x.length <= most ? x : `${x.slice(0, most).replace(/\s\S*$/, '')}…`; };
const comment = s => s.replace(/^\s*\/\*\*?|\*\/\s*$/g, '').replace(/^\s*(\/\/[/!]?|\*)\s?/gm, '').trim();

/** The note at the top of a file (after its imports, when it is there). */
export function noteOf(src) {
  const s = src.replace(/\r/g, '').replace(/^﻿/, '').replace(/^(?:(?:import\b[^\n]*|#!\[[^\n]*|\/\/ @[^\n]*|)\n)*/, '');
  const m = /^(?:(?:\/\/[^\n]*\n)+|\/\*[\s\S]*?\*\/)/.exec(s);
  return m ? comment(m[0]) : '';
}

/** What a file exports: [name, its note]. In Rust, its public functions. */
export function exportsOf(src, rust) {
  const out = [], s = src.replace(/\r/g, '');
  const rx = rust ? /((?:^[ \t]*\/\/\/[^\n]*\n)*)(?:^[ \t]*#\[[^\n]*\n)*^pub(?:\([^)]*\))? (?:async )?(?:fn|struct) (\w+)/gm
    : /(^\/\*\*(?:(?!\*\/)[\s\S])*\*\/[ \t]*\n)?^export (?:default )?(?:async )?(?:function\*?|const|let|class|interface|type|enum) ([\w$]+)/gm;
  for (const m of s.matchAll(rx)) out.push([m[2], m[1] ? tidy(comment(m[1].trim()), 240) : '']);
  return out;
}

function walk(root, dir) {
  return readdirSync(join(root, dir), { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(root, `${dir}/${e.name}`) : [`${dir}/${e.name}`]));
}

export function knows(root) {
  /* (a table of example questions is no answer to them: rows that start with a quote are left out) */
  const docs = DOCS.filter(([f]) => existsSync(join(root, f))).map(([file, name]) => ({ file, name, parts: partsOf(readFileSync(join(root, file), 'utf8').split(/\r?\n/).filter(l => !l.startsWith('| "')).join('\n'), file === 'CHANGELOG.md').filter(([h]) => h !== "PDFBrick's architecture") }));
  const files = [...walk(root, 'src'), ...walk(root, 'src-tauri/src')].filter(f => /\.(ts|js|rs)$/.test(f) && !SKIP.test(f)).sort(), at = new Map(files.map((f, i) => [f, i]));
  const code = files.map(path => {
    const s = readFileSync(join(root, path), 'utf8'), uses = new Set();
    for (const m of s.matchAll(/(?:from|import\()\s*['"](\.[^'"?]+)/g)) {
      const p = posix.join(dirname(path), m[1]), k = [p, `${p}.ts`, `${p}.js`, `${p}/index.ts`].find(x => at.has(x));
      if (k && k !== path) uses.add(at.get(k));
    }
    return { path, about: tidy(noteOf(s), 900), has: exportsOf(s, path.endsWith('.rs')), uses: [...uses].sort((a, b) => a - b) };
  });
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  return { docs, code, commands: Object.entries(pkg.scripts), packages: Object.keys(pkg.dependencies ?? {}) };
}
