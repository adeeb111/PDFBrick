// Linux commands by what they do ("list files by size" → ls -lS): its own search, because the words such a question is
// made of ("list", "file", "find", "show") are the ones a search of your files leaves out. Each example of the Linux
// pack is compared by its words and, with the meaning model, by its meaning; everyday commands come first.
import { stem, type Doc, type Passage } from './find';
import { alike, type Meaning } from './meaning';

const QUIET = new Set(('a an and are as at be by can could do does for from has have how i if in into is it its me my of on or our please should so that the their them there ' +
  'these this those to us use using want was way we what whats when where which will with would you your need about command commands linux unix ubuntu debian fedora centos terminal shell bash ' +
  'zsh cli console line tell explain mean means get run given path currently current').split(' '));
/** Other words for the same thing, as stems. */
const SAME: Record<string, string[]> = {
  folder: ['directory'], folders: ['directory'], dir: ['directory'], delete: ['remove'], remove: ['delete'], erase: ['remove', 'delete'], show: ['list', 'display', 'print'], see: ['show', 'list', 'display'], list: ['show', 'display'], display: ['show', 'print'],
  unpack: ['extract'], decompress: ['extract'], untar: ['extract'], unzip: ['extract'], zip: ['compress', 'archive'], biggest: ['size'], largest: ['size'], big: ['size'], space: ['usage'], free: ['available', 'usage'], stop: ['kill', 'terminate'], end: ['kill', 'terminate'], quit: ['kill'],
  rename: ['move'], permission: ['rights', 'access'], permissions: ['rights', 'access'], text: ['pattern', 'string'], word: ['pattern', 'string'], search: ['find'], look: ['search', 'find'], running: ['processes'], make: ['create'], new: ['create'], restart: ['reboot'], download: ['contents', 'url'], open: ['listening'], executable: ['execute'], schedule: ['cron', 'crontab'],
};
/** Everyday tasks in the words people use, where the pack's own examples say it in others: command, task, how. */
const TASKS: [string, string, string][] = [
  ['ls', 'List files by size, largest first', 'ls -lhS'], ['ls', 'List files by date, newest first', 'ls -lt'], ['ls', 'Show hidden files', 'ls -a'],
  ['rm', 'Delete a file', 'rm path/to/file'], ['rm', 'Delete a folder and everything in it (it cannot be undone)', 'rm -r path/to/directory'], ['mkdir', 'Create a new folder', 'mkdir path/to/directory'],
  ['mv', 'Rename a file or folder', 'mv old_name new_name'], ['mv', 'Move a file to another folder', 'mv path/to/file path/to/directory'], ['cp', 'Copy a file', 'cp path/to/file path/to/copy'], ['cp', 'Copy a folder', 'cp -r path/to/directory path/to/copy'],
  ['scp', 'Copy a folder to another computer over ssh', 'scp -r path/to/directory user@host:path/to/target'], ['scp', 'Copy a file to another computer over ssh', 'scp path/to/file user@host:path/to/target'],
  ['find', 'Find files by name', "find path/to/directory -name '*name*'"], ['find', 'Find large files', 'find path/to/directory -type f -size +100M'], ['grep', 'Search for text in all files of a folder', 'grep -rn "text" path/to/directory'],
  ['chmod', 'Make a file or script executable', 'chmod +x path/to/file'], ['chown', 'Change the owner of a file', 'sudo chown user path/to/file'],
  ['ps', 'Show running processes', 'ps aux'], ['pkill', 'Kill a process by name', 'pkill name'], ['kill', 'Kill a process by its id', 'kill process_id'],
  ['ss', 'Show open ports and the programs listening on them', 'sudo ss -tulpn'], ['lsof', 'Show which process uses a port', 'sudo lsof -i :8080'], ['ip', 'Show my IP address', 'ip address'],
  ['df', 'Show free disk space', 'df -h'], ['du', 'Show the size of a folder', 'du -sh path/to/directory'], ['free', 'Show memory usage and free memory', 'free -h'],
  ['tail', 'Show the last lines of a file', 'tail -n 20 path/to/file'], ['head', 'Show the first lines of a file', 'head -n 20 path/to/file'], ['tail', 'Follow a log file live as it grows', 'tail -f path/to/file'],
  ['tar', 'Compress a folder into one archive', 'tar czf archive.tar.gz path/to/directory'], ['tar', 'Extract a tar archive file', 'tar xf path/to/archive.tar.gz'],
  ['git', 'Undo the last git commit and keep its changes', 'git reset --soft HEAD~1'],
];
const words = (t: string) => (t.toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}_-]*/gu) ?? []).filter(w => !QUIET.has(w));
const key = (w: string) => { const s = stem(w); return s.length > 3 ? s.replace(/(?:e?s|e)$/, '') : s; };

interface Line { d: Doc; name: string; what: string; text: string; keys: Set<string>; top: boolean; /** from the list of everyday tasks */ task?: boolean; v?: Float32Array }
let made: { of: Doc[]; first?: Doc; lines: Line[]; df: Map<string, number>; names: Set<string>; everyday: Set<string> } | null = null;
function read(docs: Doc[]) {
  if (made && made.of.length === docs.length && made.first === docs[0]) return made;
  const lines: Line[] = [], df = new Map<string, number>();
  for (const d of docs) {
    const name = d.path.replace('pack:linux:', '');
    for (const u of d.units) {
      if (/^(Display help|View documentation|Display version)\b/.test(u.text)) continue;
      const at = u.text.lastIndexOf(`: ${name}`), what = at > 0 ? u.text.slice(0, at) : u.text;
      const keys = new Set(words(what).map(key)); for (const k of keys) df.set(k, (df.get(k) ?? 0) + 1);
      lines.push({ d, name, what, text: u.text, keys, top: (d.boost ?? 1) > 1 });
    }
  }
  for (const [name, what, how] of TASKS) {
    const d = docs.find(x => x.path === `pack:linux:${name}`); if (!d) continue;
    const keys = new Set(words(what).map(key)); for (const k of keys) df.set(k, (df.get(k) ?? 0) + 1);
    lines.push({ d, name, what, text: `${what}: ${how}`, keys, top: true, task: true });
  }
  return made = { of: docs, first: docs[0], lines, df, names: new Set(docs.map(d => d.path.replace('pack:linux:', ''))), everyday: new Set(docs.filter(d => (d.boost ?? 1) > 1).map(d => d.path.replace('pack:linux:', ''))) };
}

/** The examples that do what is asked, best first (three at most); none when nothing fits well enough. */
export function commandsFor(question: string, docs: Doc[], m?: Meaning | null): Passage[] {
  if (!docs.length) return [];
  const { lines, df, names, everyday } = read(docs), said = words(question), N = lines.length;
  if (!said.length) return [];
  const idf = (k: string) => Math.log(1 + N / (1 + (df.get(k) ?? 0)));
  /* a command named in the question ("what does chmod do", "how do I use tar"); words that are also plain English
     ("find", "top", "file") name a command only when the question is about using it */
  const aboutIt = /^\W*(what('?s| is| does| do)|how (do|does|can) (i|you|we) use|explain|man)\b/i.test(question) && said.length <= 2;
  const PLAIN = /^(find|top|file|kill|sort|cut|split|watch|date|time|free|history|host|less|more|head|tail|at|make|service|source|patch|locate|mount|screen|look|list|show|size|port|process|users?|link|test|expand|open|print|install|copy|move|search|delete|remove|compress|extract|download)$/;
  const named = new Set(said.filter(w => names.has(w) && ((aboutIt && w === said[0]) || everyday.has(w) && !PLAIN.test(w))));
  const groups = said.filter(w => !named.has(w)).map(w => [key(w), ...(SAME[w] ?? SAME[w.replace(/s$/, '')] ?? []).map(key)]);
  const weigh = (g: string[]) => Math.min(...g.filter(k => df.has(k)).map(idf), idf(g[0]));
  const total = groups.reduce((n, g) => n + weigh(g), 0) || 1, qv = m?.embed(question.replace(/\b(linux|unix|ubuntu|command|terminal|bash|shell)\b/gi, ' '));
  const out: { l: Line; n: number }[] = [];
  for (const l of lines) {
    const its = named.has(l.name);
    /* (a command named in passing, "copy a folder over ssh", does not keep out the everyday answer) */
    if (named.size && !its && !(l.task && !aboutIt)) continue;
    let held = 0;
    for (const g of its || !named.size ? groups : said.map(w => [key(w), ...(SAME[w] ?? []).map(key)])) if (l.keys.has(g[0])) held += weigh(g); else if (g.slice(1).some(k => l.keys.has(k))) held += weigh(g) * 0.85;
    const cover = groups.length ? held / (its || !named.size ? total : said.reduce((n, w) => n + idf(key(w)), 0)) : its ? 1 : 0;
    if (!named.size && cover < 0.3 && !(l.top && qv)) continue;
    const near = qv && m ? Math.max(0, alike(qv, l.v ??= m.embed(l.what))) : cover;
    const n = cover * 0.55 + near * 0.45 + (l.task ? 0.3 : l.top ? 0.16 : 0) - Math.min(0.1, l.keys.size * 0.006) + (aboutIt && named.size && l.text.startsWith(`${l.name}: `) ? 0.6 : 0);
    if ((its && (n >= 0.45 || !groups.length)) || (cover >= 0.5 && n >= 0.55) || near >= 0.7) out.push({ l, n });
  }
  out.sort((a, b) => b.n - a.n);
  const best = out[0]?.n ?? 0;
  return out.filter(x => x.n >= best - 0.12).slice(0, 3).map(({ l, n }) => ({ path: l.d.path, name: l.d.name, where: l.name, text: l.text, score: n, covered: 1, sure: 1 }));
}
