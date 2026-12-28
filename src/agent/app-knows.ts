// What Ask PDFBrick can say of PDFBrick itself: its parts and how they work, its features, and its code, file by file
// and function by function. The knowledge is collected from the project's own documents and source when the app is
// built (scripts/knows.mjs), and loaded only when it is asked about. Counts (tools, formats, Sheets' functions) are
// read from the app's own lists, so they are never out of date.
import { onLinux } from '../core/system';
import { hereText, hereWords } from '../tools/about-words';
import { answers, quoteAnswer, retrieve, sentencesOf, terms, type Doc, type Passage } from './find';
import type { Meaning } from './meaning';

export interface CodeFile { path: string; about: string; /** what it exports, each with its note */ has: [string, string][]; /** the files it uses, by their place in the list */ uses: number[] }
export interface Knows { docs: { file: string; name: string; parts: [string, string][] }[]; code: CodeFile[]; commands: [string, string][]; packages: string[] }

let loaded: Promise<Knows> | null = null;
export function appKnows(): Promise<Knows> {
  loaded ??= (async () => {
    const k = (await import('virtual:pdfbrick-knows')).default;
    /* a tool whose file has no note of its own is described by its line in the toolbox */
    const [{ TOOLS }, { ABOUT }, { HOW }] = await Promise.all([import('../tools/registry'), import('../tools/about'), import('../tools/how')]);
    const about = new Map<string, string>();
    for (const t of TOOLS) for (const f of HOW[t.id]?.code ?? []) if (!about.has(f)) about.set(f, `${t.label}: ${(ABOUT as Record<string, string>)[t.id] ?? ''}`);
    /* (what the documents for people say of Windows is put right on Linux; the code's own stays) */
    const docs = k.docs.map(d => (d.file === 'docs/ARCHITECTURE.md' ? d : { ...d, parts: d.parts.map(([h, x]): [string, string] => [hereWords(h), hereText(x)]).filter(([, x]) => x.trim()) }));
    return { ...k, docs, code: k.code.map(c => (c.about || !about.has(c.path) ? c : { ...c, about: about.get(c.path)! })) };
  })().catch(e => { loaded = null; throw e; });
  return loaded;
}

/** The documents as entries to search. `user`: only those about using PDFBrick, for every question; each answers only
 *  with every word of the question, so they never stand in for your own files. */
export const docEntries = (k: Knows, user = false): Doc[] => k.docs.filter(d => !user || d.file === 'HOW-TO-USE.md')
  .flatMap(d => d.parts.map(([where, text], i) => ({ path: `pack:doc:${d.file}:${i}`, name: `PDFBrick · ${where || d.name}`, strict: user, boost: d.file === 'docs/ARCHITECTURE.md' ? 1.5 : d.file === 'CHANGELOG.md' || d.file === 'docs/1.1-INVENTORY.md' ? 0.6 : 1, units: [{ where: where || d.name, text: `${where}. ${text}` }] })));
const codeDoc = (c: CodeFile): Doc => ({ path: `pack:code:${c.path}`, name: c.path, units: [{ where: 'Source', text: `${c.path.replace(/[/.]/g, ' ')}. ${c.about}` }, ...(c.has.some(h => h[1]) ? [{ where: 'Functions', text: c.has.filter(h => h[1]).map(([n, d]) => `${n}: ${d}`).join('\n') }] : [])] });

/** Words that only say the question is about PDFBrick or its code. */
const META = new Set(terms('pdfbrick app application program software code codebase source file files module modules new function functions class implemented implement implementation handle handles handled written works work working located defined inside under hood explain describe developer built build made does do detail detailed about part parts responsible use used feature features support supports'));
const CODE = /\b(codebase|source code|source files?|in (the |your |its )?code|the code|which (source )?(file|module|function|class)\b(?=.*\b(handles?|implements?|reads?|writes?|draws?|responsible)\b)|implemented|implementation|architecture|tech stack|src\/|src-tauri|typescript|tauri|webview2|pdfium|pdf-lib|run\(ctx\))\b/i;
/* paths (src/agent/calc.ts, agent/calc.ts), file.ts, camelCase, snake_case, SCREAMING_SNAKE, a Capitalised name called a
   class ("the Calc class") and a name with brackets ("stem()"); a bare word is as likely a term of one of your files
   ("where is overtime defined", "the main function of the contract") */
const NAMED = /(?<![\w/.-])((?:src|src-tauri|scripts|tests)\/[\w./-]+|(?:[\w-]+\/)*[\w-]+\.(?:ts|rs)|[a-z]+[A-Z]\w*|[a-z]+(?:_[a-z0-9]+)+|[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+|(?:class|interface|enum) [A-Z]\w*|[A-Z]\w* (?:class|interface|enum)|[A-Za-z_]\w*\(\))(?![\w/])/g;
/** The name in a NAMED match: "the Calc class" names Calc, "stem()" names stem. */
const nameOf = (raw: string) => raw.replace(/^(?:class|interface|enum) | (?:class|interface|enum)$|\(\)$/g, '');
/** "what is the version?" alone: PDFBrick's own version. */
const VERSION = /\b(what|which) version\b|\bversion (number|is this|am i)\b|^\W*what(?:'s| is) (?:the |your |its )?(?:current )?version(?: (?:of|for) (?:pdf\s?brick|this app|the app|this|it))?\W*$/i;
/** A question about PDFBrick itself: it says so, speaks of the code, or names a file or function of it. A question
 *  about a file of yours ("my PDFBrick invoice") is not one. */
export const aboutApp = (q: string) => !/\b(my|our) (\w+ )?pdf\s?brick\b/i.test(q) && (/\bpdf\s?brick\b/i.test(q) || CODE.test(q) || VERSION.test(q) || (q.match(NAMED) ?? []).length > 0);

export interface Said { text: string; cites: Passage[]; /** a list or a fact of the app's own: not for a model to word again */ plain?: boolean }
const cite = (path: string, name: string, where: string, text: string): Passage => ({ path, name, where, text, score: 1, covered: 1 });
const first = (s: string, n = 1) => sentencesOf(s).slice(0, n).join(' ') || s;
const cut = (s: string, n: number) => (s.length <= n ? s : `${s.slice(0, n).replace(/\s\S*$/, '')}…`);
const list = (xs: string[]) => xs.map(x => `• ${x}`).join('\n');

/** A file, a function or a folder of the code, named in the question. */
function named(q: string, k: Knows): Said | null {
  for (const raw of q.match(NAMED) ?? []) {
    const w = nameOf(raw).replace(/[./]+$/, '');
    const files = k.code.filter(c => c.path === w || c.path.endsWith(`/${w}`));
    if (files.length) {
      const asksUse = /\b(uses|use|using|imports?|depends?|calls?|needs?)\b/i.test(q);
      const said = files.slice(0, 4).map(c => {
        const me = k.code.indexOf(c), by = k.code.filter(x => x.uses.includes(me)).map(x => x.path), uses = c.uses.map(i => k.code[i].path);
        const rows = (label: string, xs: string[], none: string) => (xs.length ? `${label} (${xs.length}): ${xs.slice(0, 12).join(', ')}${xs.length > 12 ? '…' : ''}` : none);
        return [`${c.path}${c.about ? `: ${c.about}` : ''}`, c.has.length && !asksUse ? `It exports: ${c.has.slice(0, 16).map(h => h[0]).join(', ')}${c.has.length > 16 ? '…' : ''}` : '', rows('Used by', by, 'No other file imports it.'), asksUse ? rows('It uses', uses, 'It uses no other file.') : ''].filter(Boolean).join('\n');
      });
      return { text: said.join('\n\n'), cites: files.slice(0, 4).map(c => cite(`pack:code:${c.path}`, c.path, 'Source', c.about)), plain: true };
    }
    const at = k.code.flatMap(c => c.has.filter(h => h[0] === w).map(h => ({ c, note: h[1] })));
    if (at.length) return { text: at.slice(0, 5).map(({ c, note }) => `${w} is in ${c.path}${note ? `: ${note}` : ''}\n${c.path}: ${first(c.about)}`).join('\n\n'), cites: at.slice(0, 5).map(x => cite(`pack:code:${x.c.path}`, x.c.path, 'Source', x.note || x.c.about)), plain: true };
    const inside = k.code.filter(c => c.path.startsWith(`${w}/`));
    if (inside.length) return { text: `${w} has ${inside.length} source files:\n${list(inside.slice(0, 20).map(c => `${c.path.slice(w.length + 1)}${c.about ? `: ${cut(first(c.about), 150)}` : ''}`))}${inside.length > 20 ? `\nand ${inside.length - 20} more` : ''}`, cites: [cite(`pack:code:${w}`, w, 'Source', '')], plain: true };
  }
  return null;
}

/** Counts and lists, read from the app's own. */
async function counted(q: string, k: Knows): Promise<Said | null> {
  const own = (text: string, where: string): Said => ({ text, cites: [cite('pack:app', 'PDFBrick', where, text)], plain: true });
  if (VERSION.test(q)) return own(`This is PDFBrick ${__APP_VERSION__} (build ${__APP_BUILD__}).`, 'Version');
  if (/\bhow (big|large) is the (code|codebase)|how many (source )?(files|modules|functions)\b.*\b(code|codebase|source|pdfbrick)\b/i.test(q) && !/\bsheets\b/i.test(q)) return own(`PDFBrick's code has ${k.code.length} source files: ${k.code.filter(c => !c.path.endsWith('.rs')).length} in TypeScript (src) and ${k.code.filter(c => c.path.endsWith('.rs')).length} in Rust (src-tauri). They export ${k.code.reduce((n, c) => n + c.has.length, 0).toLocaleString('en-US')} functions, classes and types.`, 'Source');
  const fn = /\b([A-Z][A-Z0-9.]{1,})\b/g, sheets = /\b(sheets|formulas?|functions?|spreadsheet|excel)\b/i.test(q);
  if (sheets) {
    const { FN_ARGS, whyNot } = await import('../office/fn-catalog'), names = Object.keys(FN_ARGS);
    /* (a two-letter name, IF, OR, PI, counts only when Sheets has it: "IT" or "OK" is a word) */
    const asked = [...q.matchAll(fn)].map(m => m[1]).filter(w => !/^(PDF|CSV|XLSX|PDFBRICK)$/.test(w) && (w.length > 2 || FN_ARGS[w] !== undefined));
    if (asked.length) return own(asked.map(w => (FN_ARGS[w] !== undefined ? `Yes, Sheets has ${w}: =${w}(${FN_ARGS[w]})` : whyNot(w) ?? `${w} is not among the ${names.length} functions Sheets lists.`)).join('\n'), 'Sheets functions');
    if (/\b(how many|which|what|list|all)\b.*\b(functions?|formulas?)\b/i.test(q) && !terms(q).some(w => !META.has(w) && !/^(sheet|formula|excel|spreadsheet|have|know|list|there)$/.test(w))) return own(`Sheets lists ${names.length} functions while you type a formula. Some of them: ${['SUM', 'IF', 'SUMIFS', 'XLOOKUP', 'VLOOKUP', 'INDEX', 'MATCH', 'FILTER', 'SORT', 'UNIQUE', 'LET', 'LAMBDA', 'TEXT', 'EDATE', 'PMT'].filter(n => FN_ARGS[n] !== undefined).join(', ')}. Ask for one by its name in capitals to see its arguments.`, 'Sheets functions');
  }
  if (/\b(how many|which|what|list|all)\b.*\btools\b/i.test(q) && !terms(q).some(w => !META.has(w) && !/^(tool|have|there|available|availabl|list|includ|offer|come|group|kind|total)$/.test(w))) {
    const [{ TOOLS, visible }, { GROUPS }] = await Promise.all([import('../tools/registry'), import('../tools/types')]), ts = TOOLS.filter(visible);
    return own(`PDFBrick has ${ts.length} tools:\n${list(GROUPS.map(g => [g, ts.filter(t => t.group === g.id)] as const).filter(([, l]) => l.length).map(([g, l]) => `${g.label} (${l.length}): ${l.map(t => t.label).join(', ')}`))}`, 'Tools');
  }
  if (/\b(formats?|file types?|kinds? of files?|types? of files?|extensions?)\b/i.test(q) && /\b(open|opens|read|reads|support|supports|supported|handle|which|what|how many)\b/i.test(q) && !terms(q).some(w => !META.has(w) && !/^(format|typ|type|kind|extension|open|read|support|list|can)$/.test(w))) {
    const { FORMATS } = await import('../formats/registry');
    return own(`PDFBrick opens ${FORMATS.length} kinds of file: ${FORMATS.map(f => `${f.name} (${f.exts.slice(0, 4).map(e => `.${e}`).join(' ')}${f.exts.length > 4 ? ' …' : ''})`).join(', ')}.`, 'File formats');
  }
  if (/\b(what (can|does) pdf\s?brick do|what is pdf\s?brick|features? (of|in|does)|(main|all|list|key)\b.*\bfeatures)\b/i.test(q) && !terms(q).some(w => !META.has(w) && !/^(main|all|list|key|can|have|there)$/.test(w))) {
    const { TOOLS, visible } = await import('../tools/registry');
    return own(`PDFBrick reads, edits, makes and checks documents on your own computer; nothing is uploaded.\n${list([
      `PDF: read, edit, sign, redact, compare, OCR and ${TOOLS.filter(visible).length} tools`, 'Write, Sheets and Slides: Word, Excel and PowerPoint files without Office', 'Draw: diagrams, network maps and sketches', 'Notes, Database Studio, Research and Publish',
      `Workflow Studio: the same steps on many files, and watched folders${onLinux() ? '' : ' (Windows app)'}`, 'Web Studio, App Builder, Visualization Studio, Visual Notes and Story', 'Print, Scan, Screenshot and Form Studio', 'Inspect: what is inside a PDF, preflight and document tests', 'Packet captures, and a Terminal with every tool as a command',
      'Ask PDFBrick: questions about your files, workbooks and PDFBrick itself'])}\nAsk about any of them for more.`, 'Features');
  }
  const news = /\b(what'?s new|whats new|what is new|new in|changed in|changes in|changelog|release notes)\b/i.test(q) ? k.docs.find(d => d.file === 'CHANGELOG.md') : undefined;
  if (news) {
    const of = (h: string) => /^(\d+\.\d+\.\d+)/.exec(h)?.[1] ?? '', asked = /\b\d+\.\d+(\.\d+)?\b/.exec(q)?.[0];
    const all = news.parts.map(([h]) => of(h)).filter(Boolean), v = asked ? all.find(x => x.startsWith(asked)) : all[0];
    if (v) return { text: `${news.parts.find(([h]) => of(h) === v)![0].split(':')[0]}\n${list(news.parts.filter(([h]) => of(h) === v).map(([h, x]) => `${h.split(': ').slice(1).join(': ') || 'In short'}: ${cut(x.replace(/\n?- /g, '; ').replace(/^; /, ''), 260)}`))}`, cites: [cite('pack:doc:CHANGELOG.md', 'PDFBrick · Changelog', v, '')], plain: true };
  }
  if (/\bnpm\b/i.test(q)) {
    const want = new Set(terms(q)), cs = k.commands.filter(([n, c]) => terms(`${n.replace(/[:-]/g, ' ')} ${c}`).some(w => want.has(w)));
    if (cs.length) return own(`From the project's folder (after npm install):\n${list(cs.slice(0, 10).map(([n, c]) => `npm run ${n}: ${cut(c, 110)}`))}`, 'package.json');
  }
  if (/\b(packages|dependencies|libraries|third.party)\b/i.test(q)) return own(`PDFBrick is built with ${k.packages.length} packages: ${k.packages.join(', ')}. Their licences are in THIRD-PARTY-NOTICES.md.`, 'package.json');
  return null;
}

/** A part of a document as an answer: all of it, or of a long list the lines that say what is asked. */
function shown(d: Doc, want: Set<string>): string {
  const u = d.units[0], text = u.text.slice(u.where.length + 2), lines = text.split('\n'), n = (l: string) => terms(l).filter(w => want.has(w)).length;
  const most = Math.max(...lines.map(n));
  return cut(lines.filter(l => /^- /.test(l)).length >= 5 && most > 0 && !terms(u.where).some(w => want.has(w)) ? lines.filter(l => n(l) === most).join('\n') : text, 1400);
}

/** The answer to a question about PDFBrick, with the parts it rests on; null when its documents and code do not hold
 *  one. The passages also go to a model, when one is chosen, to put in words. */
export async function askApp(q: string, k: Knows, extra: Doc[] = [], m?: Meaning | null): Promise<Said | null> {
  /* (questions about PDFBrick are answered from PDFBrick's own packs, never from the Stoic texts) */
  extra = extra.filter(d => !d.path.startsWith('pack:stoic:'));
  const sure = named(q, k) ?? await counted(q, k);
  if (sure) return sure;
  const words = [...new Set(terms(q))], about = words.filter(w => !META.has(w)), subject = (about.length ? about : words).join(' ');
  if (!subject) return null;
  const inCode = /\b(where|which (source )?(file|module|function|class)|what (file|module|function))\b/i.test(q) && (CODE.test(q) || /\b(file|module|function|class|code)\b/i.test(q));
  const docs = docEntries(k);
  /* a part whose heading is what is asked: all of it */
  const want = new Set(terms(subject));
  if (!inCode) {
    const parts = docs.filter(d => !d.path.includes('CHANGELOG')).map(d => ({ d, h: new Set(terms(d.units[0].where)), body: new Set(terms(d.units[0].text)) }));
    /* a word few parts have says most of what is asked ("sign", not "pdf") */
    const weight = new Map([...want].map(w => [w, Math.log(1 + parts.length / (1 + parts.filter(p => p.body.has(w)).length))])), whole = [...weight.values()].reduce((x, y) => x + y, 0);
    const sum = (has: (w: string) => boolean) => [...want].reduce((x, w) => x + (has(w) ? weight.get(w)! : 0), 0) / whole;
    const part = parts.map(p => { const head = sum(w => p.h.has(w)), held = sum(w => p.body.has(w)); return { d: p.d, ok: head >= 0.4 && held >= 0.5, score: (head * 3 + held + 0.3 * words.filter(w => p.h.has(w) && !want.has(w)).length - p.h.size * 0.03) * (p.d.boost ?? 1) }; }).filter(x => x.ok).sort((a, b) => b.score - a.score)[0];
    if (part) return { text: shown(part.d, want), cites: [cite(part.d.path, part.d.name, part.d.units[0].where, part.d.units[0].text)] };
  }
  const code = k.code.filter(c => c.about).map(codeDoc);
  if (inCode && /\bfunction\b/i.test(q)) {
    /* the functions whose names and notes say it ("reads xlsx": readXlsx) */
    const fns = k.code.flatMap(c => c.has.map(([n, note]) => {
      const nm = new Set(terms(n.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/_/g, ' '))), nt = new Set(terms(note));
      return { c, n, note, score: [...want].reduce((x, w) => x + (nm.has(w) ? 2 : nt.has(w) ? 1 : 0), 0) / want.size - nm.size * 0.05, all: [...want].every(w => nm.has(w) || nt.has(w)) };
    })).filter(x => x.all).sort((a, b) => b.score - a.score).slice(0, 5);
    if (fns.length) return { text: list(fns.map(x => `${x.n} (${x.c.path}): ${cut(x.note || first(x.c.about), 200)}`)), cites: [...new Map(fns.map(x => [x.c.path, cite(`pack:code:${x.c.path}`, x.c.path, 'Source', x.c.about)])).values()] };
  }
  if (inCode) {
    const ps = retrieve(code, subject, 12, m).filter(p => p.covered >= 0.6 || answers(p)), seen = new Set<string>();
    const best = ps.filter(p => p.score >= ps[0].score * 0.4 && !seen.has(p.path) && seen.add(p.path)).slice(0, 4);
    if (best.length) return { text: list(best.map(p => `${p.name}: ${cut(first(k.code.find(c => c.path === p.name)!.about), 240)}`)), cites: best };
  }
  /* the documents first, then the tools' own cards, then the code; each must hold most of what is asked */
  const log = (d: Doc) => d.path.includes('CHANGELOG'), read = docs.filter(d => !log(d));
  const trouble = /\b(fail|fails|failed|error|wrong|problem|can't|cannot|won't|not work)/i.test(q);
  for (const set of [read, extra.map(d => ({ ...d, strict: false, units: trouble ? d.units : d.units.filter(u => u.where !== 'If it fails') })), docs.filter(log), code]) {
    const ps = retrieve(set, subject, 8, m), good = Object.assign(ps.filter(p => p.covered > 0.65 && answers(p)), { fixed: ps.fixed });
    if (!good.length) continue;
    /* a part of a document is short: it is shown whole, as it was written to be read */
    if (set === read) return { text: shown(docs.find(d => d.path === good[0].path)!, want), cites: good.slice(0, 1) };
    const a = quoteAnswer(subject, good, m);
    if (a.found) return { text: a.text, cites: a.cites };
  }
  return null;
}
