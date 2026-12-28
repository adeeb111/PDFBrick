// Ask PDFBrick's knowledge packs: what it can answer from besides your own files. All of it ships with the app:
//  - PDFBrick: every tool (its one line, its Learn card's steps, what to do if it fails, the files that do it), every
//    brick (what it works on), the how-to, and how the code is put together, for developers (app-knows.ts has the rest);
//  - Office and PDF: how the files work (guide.ts);
//  - Linux: tldr-pages, the common and Linux commands with examples (CC BY 4.0; in the desktop app's folder);
//  - the Stoics: Marcus Aurelius' Meditations and Epictetus' Enchiridion and Discourses (public domain; stoic.ts).
// Each piece is a Doc like an indexed file's, so the same search and answers work on it; its path starts "pack:".
import { hereWords } from '../tools/about-words';
import type { Doc } from './find';

export const isPack = (path: string) => path.startsWith('pack:');

/** How PDFBrick's code is put together: for questions about the code (and the model's instructions for them). */
const DEV_NOTES: [string, string][] = [
  ['PDFBrick at a glance', 'PDFBrick is an offline desktop workspace for Windows and Linux: Tauri 2 with a TypeScript and Vite front end, a Rust back end and the PDFium renderer. It installs per user without admin rights and makes no network calls by itself: Check for updates asks GitHub, Find papers in Research asks Crossref and OpenAlex, and an AI connection the person sets up in Settings talks to a model. Privacy and local-only processing are hard requirements.'],
  ['Who changes a document', 'The Document Controller (src/core/) is the only code that changes a document. The engine (src/engine/, PDFium) only reads, and mirrors what the controller holds.'],
  ['How a tool is added', 'A tool lives in src/tools/<group>/<tool>.ts and exports run(ctx). It is registered with one entry in src/tools/registry.ts and loads when first used. A new tool also gets a Learn card, made by tools/how-it-works/ (build.py from short.py and long.py, into src/tools/how.ts), and a one-line description in src/tools/about.ts.'],
  ['How a file format is added', 'File formats are declared in src/formats/registry.ts. Readers run in a worker and return plain data.'],
  ['The separate modules', 'Office (Write, Sheets, Slides), Draw, Projects (.brick files) and Paper-to-Data are separate modules with their own rules. Bricks (automation) live in src/bricks/, Workflow Studio in src/workflow/, Ask PDFBrick in src/agent/.'],
  ['How a tool saves', 'Saving always goes through ctx.download or ctx.saveFiles, so the desktop app can ask where to save.'],
  ['Comments in the code', 'Never put a // comment after code on the same line: code added to that line later would become part of the comment. Use /* */ for a note after code; a // comment on its own line is fine. npm run check:comments finds them (and --fix converts them).'],
  ['Before a change is done', 'npm run typecheck, npm test and npm run check:comments must pass; the Rust side has cargo test. Changes that alter behaviour get tests: unit tests, round trips, and damaged files.'],
];
/** The model's instructions when a question is about PDFBrick's code (the person's own words for how it is built). */
export const DEV_SYSTEM = `You are an expert assistant for the PDFBrick codebase. PDFBrick is an offline desktop workspace for Windows and Linux (Tauri 2 + TypeScript/Vite frontend + Rust backend + PDFium renderer). It runs fully offline, installs per-user without admin rights, and makes no network calls of its own (only an AI connection the user turns on in Settings does).
Architecture rules: the Document Controller (src/core/) is the only code that mutates a document; the engine (src/engine/, PDFium) is read-only and mirrors it. Tools live in src/tools/<group>/<tool>.ts, export run(ctx), are registered in src/tools/registry.ts and load on demand; new tools also get a Learn card (tools/how-it-works/). File formats are declared in src/formats/registry.ts; readers run in a worker and return plain data. Office (Write/Sheets/Slides), Draw, Projects (.brick) and Paper-to-Data are separate modules. Saving goes through ctx.download or ctx.saveFiles.
Style: never put // comments after code on the same line (use /* */); match the surrounding code; no network calls; add or update tests (unit, round-trip, damaged files); npm run typecheck, npm test and npm run check:comments must pass.
Name exact files and registration steps. If the passages do not show something, say so rather than guessing.`;
/** A question about PDFBrick's code rather than about using it. */
export const aboutCode = (q: string) => /\b(src\/|\.ts\b|\.rs\b|typescript|rust|tauri|vite|pdfium|codebase|source code|the code|register (a|the|my)? ?tool|add a (new )?(tool|format|brick)|registry|run\(ctx\)|ctx\.|controller|check:comments|npm (run|test)|cargo|pull request|commit)\b/i.test(q);

let cache: Promise<Doc[]> | null = null;
/** Every pack, made once and kept while the app is open. */
export function packDocs(): Promise<Doc[]> {
  cache ??= build().catch(() => { cache = null; return []; });
  return cache;
}

const plain = (svg: string) => [...svg.matchAll(/aria-label="([^"]*)"/g)].map(m => m[1]).join('. ');

async function build(): Promise<Doc[]> {
  const out: Doc[] = [];
  const [{ TOOLS }, { ABOUT }, { HOW }, { LEARN }, { GUIDE }] = await Promise.all([import('../tools/registry'), import('../tools/about'), import('../tools/how'), import('../tools/learn'), import('./guide')]);
  for (const tool of TOOLS) {
    const h = HOW[tool.id], units: Doc['units'] = [];
    const about = (ABOUT as Record<string, string>)[tool.id];
    units.push({ where: 'What it does', text: `${tool.label}: ${about ?? ''} (also called ${tool.keywords.slice(0, 8).join(', ')})` });
    const l = LEARN[tool.id];
    if (l) {
      units.push({ where: 'Steps', text: hereWords(l.steps.map(([, short, line]) => `${short}: ${line}`).join(' ')) });
      units.push({ where: 'How it works', text: hereWords([...l.method, l.expect].join(' ')) });
    }
    if (h) {
      units.push({ where: 'How it works', text: hereWords([h.q, ...h.figs.map(f => `${plain(f[0])}. ${f[1]}`), plain(h.steps), h.note ?? ''].filter(Boolean).join(' ')) });
      for (const [head, text] of h.more ?? []) units.push({ where: hereWords(head), text: hereWords(text) });
      if (h.fail.length) units.push({ where: 'If it fails', text: hereWords(h.fail.map(([p, f]) => `${p}: ${f}`).join(' ')) });
      if (h.code.length) units.push({ where: 'For developers', text: `The code for ${tool.label} is in ${h.code.join(', ')}.` });
    }
    out.push({ path: `pack:tool:${tool.id}`, name: `PDFBrick · ${tool.label}`, strict: true, units });
  }
  try {
    const [{ bricks }] = await Promise.all([import('../bricks/registry'), import('../bricks/builders')]);
    for (const b of bricks().filter(b => !/^(test|gate)-/.test(b.id) && !b.sessionOnly)) {
      out.push({ path: `pack:brick:${b.id}`, name: `Brick · ${b.label}`, strict: true, units: [{ where: 'Brick', text: `${b.label}: a brick for Workflow Studio and Ask PDFBrick. It works on ${b.takes.join(', ')} files; files of other kinds pass through it unchanged. Stack it with other bricks to combine steps.` }] });
    }
  } catch { /* no bricks in this build */ }
  out.push({ path: 'pack:dev', name: 'PDFBrick · For developers', strict: true, units: DEV_NOTES.map(([where, text]) => ({ where, text })) });
  GUIDE.forEach(([title, text], i) => out.push({ path: `pack:guide:${i}`, name: `Guide · ${title}`, strict: true, boost: 1.3, units: [{ where: title, text: `${title}. ${text}` }] }));
  try { const A = await import('./app-knows'); out.push(...A.docEntries(await A.appKnows(), true)); } catch { /* not in this build */ }
  out.push(...await linux());
  /* the Stoics: Marcus Aurelius and Epictetus, public-domain translations (stoic.ts) */
  try {
    const { stoicPassages, AUTHOR } = await import('./stoic'), ps = await stoicPassages();
    for (const book of ['Meditations', 'Enchiridion', 'Discourses'] as const) {
      const units = ps.filter(p => p.book === book).map(p => ({ where: p.where, text: p.text }));
      if (units.length) out.push({ path: `pack:stoic:${book.toLowerCase()}`, name: `${book} · ${AUTHOR[book]}`, strict: true, units });
    }
  } catch { /* not in this build */ }
  return out;
}

/** The commands people use every day: they come first when several commands fit. */
const EVERYDAY = new Set(('ls cd cp mv rm mkdir rmdir touch cat less more head tail grep find locate which whereis chmod chown chgrp ln df du free top htop ps kill killall pkill pgrep ' +
  'tar gzip gunzip zip unzip bzip2 xz curl wget ssh scp rsync sftp ping traceroute ip ifconfig netstat ss dig nslookup host nc nmap tcpdump sudo su useradd usermod ' +
  'userdel passwd groups id whoami uname hostname uptime date cal history alias echo printf sed awk sort uniq wc cut tr tee xargs diff patch file stat mount umount lsblk ' +
  'fdisk mkfs systemctl journalctl service crontab at nohup bg fg jobs screen tmux vim nano man apt apt-get dpkg yum dnf rpm snap pip git make gcc watch env export source ' +
  'readlink basename dirname realpath shutdown reboot lsof dmesg lscpu lsusb lspci ethtool iptables nft ufw openssl base64 md5sum sha256sum split nproc ln shred').split(' '));

interface Tldr { pages: { name: string; about: string; examples: [string, string][] }[] }
/** The Linux pack: one entry a command, each example a line ("Extract an archive → tar xf file.tar"). */
export function linuxDocs(p: Tldr): Doc[] {
  /* (a page that is not the shape fetch-packs writes is left out, not the whole pack) */
  const pages = (Array.isArray(p?.pages) ? p.pages : []).filter(c => c && typeof c.name === 'string' && c.name && typeof c.about === 'string')
    .map(c => ({ ...c, examples: (Array.isArray(c.examples) ? c.examples : []).filter(e => Array.isArray(e) && typeof e[0] === 'string' && typeof e[1] === 'string') }));
  return pages.map(c => ({ path: `pack:linux:${c.name}`, name: `Linux · ${c.name}`, boost: EVERYDAY.has(c.name) ? 2.5 : 1, units: [{ where: c.name, text: `${c.name}: ${c.about}` }, ...c.examples.map(([what, code]) => ({ where: c.name, text: `${what}: ${code}` }))] }));
}
async function linux(): Promise<Doc[]> {
  if (!('__TAURI_INTERNALS__' in window)) return [];
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    const b = await invoke<ArrayBuffer>('pack_read', { name: 'linux.json' });
    return linuxDocs(JSON.parse(new TextDecoder().decode(b)));
  } catch { return []; }
}
