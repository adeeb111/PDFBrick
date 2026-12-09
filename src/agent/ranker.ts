// A ranking learned from what you do, on this PC: which passages Ask shows first. Each answer remembers the passages it
// had; opening one says it was the right one, "Not right" says it was not. Each says one passage was better than
// another, and a tiny model (seven weights, pairwise logistic regression) learns what kind of passage answers you: one
// that holds more of the question's words, a newer file, a file you named, one alike in meaning… It only orders the
// first few passages again, never decides whether there is an answer, and starts once it has 20 lessons.

export interface Shown { path: string; page?: number; f: number[] }
type Lesson = { win: number[]; lose: number[] };

const KEY = 'pdfbrick.ask.ranker', MOST = 400, START = 20, FEATURES = 7;
let lessons: Lesson[] = [], w: number[] = new Array(FEATURES).fill(0);
try { const v = JSON.parse(localStorage.getItem(KEY) || 'null'); if (v?.w?.length === FEATURES) { lessons = v.lessons ?? []; w = v.w; } } catch { /* starts empty */ }
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify({ w, lessons })); } catch { /* learned again */ } };

/** What a passage is, as the ranker sees it (each 0 to 1). */
export function features(p: { score: number; sure?: number; near?: number; covered: number; named?: boolean; modified?: number; path: string }, top: number, now = Date.now()): number[] {
  const days = p.modified ? Math.max(0, (now - p.modified) / 86_400_000) : 3650;
  return [top ? p.score / top : 0, p.sure ?? 0, p.near ?? 0, p.covered, p.named ? 1 : 0, Math.exp(-days / 365), p.path.startsWith('pack:') ? 1 : 0];
}

/* what each recent answer showed, by its question */
const shown = new Map<string, Shown[]>();
const norm = (q: string) => q.toLowerCase().replace(/\s+/g, ' ').trim();
/** Remembers the passages an answer had (the last 30 answers). */
export function rememberShown(question: string, list: Shown[]) {
  shown.set(norm(question), list.slice(0, 8));
  if (shown.size > 30) shown.delete(shown.keys().next().value!);
}

/** A lesson from what you did: you opened this source (good), or said it was not right (not good). */
export function learnFrom(question: string, path: string, good: boolean) {
  const list = shown.get(norm(question));
  const me = list?.find(s => s.path === path);
  if (!list || !me) return;
  for (const o of list) if (o !== me && o.path !== path) lessons.push(good ? { win: me.f, lose: o.f } : { win: o.f, lose: me.f });
  lessons = lessons.slice(-MOST);
  train();
  keep();
}

/** Trains the weights again on every lesson kept (a few passes; a few milliseconds). */
function train() {
  w = new Array(FEATURES).fill(0);
  for (let pass = 0; pass < 30; pass++) for (const l of lessons) {
    const d = l.win.map((x, i) => x - l.lose[i]), z = d.reduce((n, x, i) => n + x * w[i], 0), g = 1 / (1 + Math.exp(z));
    for (let i = 0; i < FEATURES; i++) w[i] += 0.1 * (g * d[i] - 0.01 * w[i]);
  }
}

/** Whether the ranker has learned enough to be used. */
export const ready = () => lessons.length >= START;
/** How many lessons it has learned from. */
export const learnedCount = () => lessons.length;
/** The first `top` passages put in the order the ranker prefers (the rest stay where they were); unchanged until ready. */
export function rerank<P>(ps: P[], f: (p: P) => number[], top = 6): P[] {
  if (!ready() || ps.length < 2) return ps;
  const head = ps.slice(0, top).map((p, i) => ({ p, s: f(p).reduce((n, x, k) => n + x * w[k], 0) - i * 0.001 }));
  return [...head.sort((a, b) => b.s - a.s).map(x => x.p), ...ps.slice(top)];
}
/** Forgets every lesson ("Clear" in Memory). */
export function forgetRanker() { lessons = []; w = new Array(FEATURES).fill(0); try { localStorage.removeItem(KEY); } catch { /* nothing kept */ } }
/** For tests: the lessons as they are. */
export const _lessons = () => lessons;
