// A slide's show in PowerPoint's own XML: what comes in and goes out click by click (p:timing), how the slide comes in
// (p:transition) and how long it was shown when the talk was rehearsed (advTm). Written from what is set here, or kept
// from the original with only the steps of shapes that are gone taken out.
import type { Build, DPage } from '../draw/model';

/** What is out of sight after the first `step` clicks: an item starts hidden when the first thing a click does is bring
 *  it in. */
export function hiddenAt(builds: Build[], step: number): Set<string> {
  const hide = new Set<string>(), met = new Set<string>();
  for (const b of builds) {
    for (const id of b.ids) if (!met.has(id)) { met.add(id); hide.add(id); }
    for (const id of b.out ?? []) met.add(id);
  }
  for (const b of builds.slice(0, step)) { for (const id of b.ids) hide.delete(id); for (const id of b.out ?? []) hide.add(id); }
  return hide;
}

// ---------------------------------------------------------------- written from the builds
const SUB = { u: 1, r: 2, d: 4, l: 8 } as const;
/** The slide's p:timing for these builds. `shape`: the ids an item's shapes have on the slide; `text`: those that are
 *  shapes holding text, which PowerPoint also lists in bldLst. */
export function timingXml(builds: Build[] | undefined, shape: (item: string) => number[], text: Set<number> = new Set()): string {
  if (!builds?.length) return '';
  let id = 2;
  const next = () => ++id, seen = new Map<number, number>(), listed: string[] = [];
  const effect = (b: Build, sp: number, out: boolean, node: string) => {
    const kind = b.effect, dir = b.dir ?? 'd', me = next();
    const tgt = `<p:tgtEl><p:spTgt spid="${sp}"/></p:tgtEl>`;
    const show = (delay: number) => `<p:set><p:cBhvr><p:cTn id="${next()}" dur="1" fill="hold"><p:stCondLst><p:cond delay="${delay}"/></p:stCondLst></p:cTn>${tgt}<p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst></p:cBhvr><p:to><p:strVal val="${out ? 'hidden' : 'visible'}"/></p:to></p:set>`;
    const fade = () => `<p:animEffect transition="${out ? 'out' : 'in'}" filter="fade"><p:cBhvr><p:cTn id="${next()}" dur="500"/>${tgt}</p:cBhvr></p:animEffect>`;
    const val = (v: string) => `<p:val>${v === '0' ? '<p:fltVal val="0"/>' : `<p:strVal val="${v}"/>`}</p:val>`;
    const move = (attr: string, away: string) => {
      const home = out ? attr : `#${attr}`, [from, to] = out ? [home, away] : [away, home];
      return `<p:anim calcmode="lin" valueType="num"><p:cBhvr${kind === 'fly' ? ' additive="base"' : ''}><p:cTn id="${next()}" dur="500" fill="hold"/>${tgt}<p:attrNameLst><p:attrName>${attr}</p:attrName></p:attrNameLst></p:cBhvr><p:tavLst><p:tav tm="0">${val(from)}</p:tav><p:tav tm="100000">${val(to)}</p:tav></p:tavLst></p:anim>`;
    };
    const h = out ? '' : '#';
    const steps = kind === 'fade' ? fade()
      : kind === 'fly' ? move('ppt_x', dir === 'l' ? `0-${h}ppt_w/2` : dir === 'r' ? `1+${h}ppt_w/2` : `${h}ppt_x`) + move('ppt_y', dir === 'u' ? `0-${h}ppt_h/2` : dir === 'd' ? `1+${h}ppt_h/2` : `${h}ppt_y`)
      : kind === 'zoom' ? move('ppt_w', '0') + move('ppt_h', '0') + fade() : '';
    const grp = seen.get(sp) ?? 0;
    const inList = text.has(sp);
    if (inList) { seen.set(sp, grp + 1); listed.push(`<p:bldP spid="${sp}" grpId="${grp}"/>`); }
    const preset = { appear: 1, fade: 10, fly: 2, zoom: 53 }[kind], sub = kind === 'fly' ? SUB[dir] : kind === 'zoom' ? (out ? 32 : 16) : 0;
    /* (one leaving goes out of sight when its effect ends) */
    return `<p:par><p:cTn id="${me}" presetID="${preset}" presetClass="${out ? 'exit' : 'entr'}" presetSubtype="${sub}" fill="hold"${inList ? ` grpId="${grp}"` : ''} nodeType="${node}"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>${out ? steps + show(steps ? 499 : 0) : show(0) + steps}</p:childTnLst></p:cTn></p:par>`;
  };
  const clicks = builds.map(b => {
    const a = next(), c = next(), todo = [...[...new Set(b.ids.flatMap(shape))].map((sp): [number, boolean] => [sp, false]), ...[...new Set((b.out ?? []).flatMap(shape))].map((sp): [number, boolean] => [sp, true])];
    const fx = todo.map(([sp, out], k) => effect(b, sp, out, k ? 'withEffect' : 'clickEffect')).join('');
    return fx && `<p:par><p:cTn id="${a}" fill="hold"><p:stCondLst><p:cond delay="indefinite"/></p:stCondLst><p:childTnLst><p:par><p:cTn id="${c}" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>${fx}</p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par>`;
  }).join('');
  if (!clicks) return '';
  const turn = (n: string, evt: string) => `<p:${n}><p:cond evt="${evt}" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:${n}>`;
  return `<p:timing><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst><p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq"><p:childTnLst>${clicks}</p:childTnLst></p:cTn>${turn('prevCondLst', 'onPrev')}${turn('nextCondLst', 'onNext')}</p:seq></p:childTnLst></p:cTn></p:par></p:tnLst>${listed.length ? `<p:bldLst>${listed.join('')}</p:bldLst>` : ''}</p:timing>`;
}

/** A slide's transition as PowerPoint writes it (speed from its length), with the rehearsed time. */
export function transitionXml(tr?: DPage['transition'], secs?: number): string {
  const adv = secs ? ` advTm="${Math.round(secs * 1000)}"` : '';
  if (!tr) return adv ? `<p:transition${adv}/>` : '';
  const ms = Math.round(tr.ms ?? 500), spd = ms <= 350 ? 'fast' : ms <= 750 ? 'med' : 'slow';
  const dir = tr.dir && (tr.kind === 'push' || tr.kind === 'wipe' || tr.kind === 'cover') ? ` dir="${tr.dir}"` : tr.kind === 'split' ? ` orient="${tr.dir === 'u' || tr.dir === 'd' ? 'horz' : 'vert'}"` : '', at = (more: string) => `<p:transition spd="${spd}"${more}${adv}><p:${tr.kind}${dir}/></p:transition>`;
  /* (its exact length is PowerPoint 2010's: older ones read the speed) */
  if ([300, 500, 1000].includes(ms)) return at('');
  return `<mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"><mc:Choice xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main" Requires="p14">${at(` p14:dur="${ms}"`)}</mc:Choice><mc:Fallback>${at('')}</mc:Fallback></mc:AlternateContent>`;
}

// ---------------------------------------------------------------- kept from the original
/** One element of a piece of XML: where it starts and ends, its opening tag and what is in it. */
interface Node { name: string; open: string; from: number; to: number; kids: Node[]; up?: Node }
function nodes(xml: string): Node {
  const root: Node = { name: '', open: '', from: 0, to: xml.length, kids: [] };
  let at = root;
  for (const m of xml.matchAll(/<(\/?)(?:[\w-]+:)?([\w-]+)\b[^>]*?(\/?)>/g)) {
    if (m[1]) { at.to = m.index! + m[0].length; at = at.up ?? root; continue; }
    const n: Node = { name: m[2], open: m[0], from: m.index!, to: m.index! + m[0].length, kids: [], up: at };
    at.kids.push(n);
    if (!m[3]) at = n;
  }
  return root;
}
const num = (open: string, name: string) => Number(new RegExp(`\\s${name}="(\\d+)"`).exec(open)?.[1] ?? NaN);
const all = (n: Node): Node[] => n.kids.flatMap(k => [k, ...all(k)]);

/** The original's p:timing with the steps of shapes no longer on the slide (or of paragraphs no longer in them) taken
 *  out. `shapes`: the slide's shapes by id, each with how many paragraphs it has. `lost`: how many steps went. */
export function pruneTiming(xml: string, shapes: Map<number, number>): { xml: string; lost: number } {
  const root = nodes(xml), cut = new Set<Node>(), click = new Set<Node>();
  let lost = 0;
  const cls = (n: Node) => n.kids.some(k => k.name === 'cTn' && /\spresetClass="/.test(k.open));
  const gone = (n: Node): boolean => { for (let q: Node | undefined = n; q; q = q.up) if (cut.has(q)) return true; return false; };
  for (const t of all(root)) {
    if (!/^(spTgt|inkTgt)$/.test(t.name)) continue;
    const paras = shapes.get(num(t.open, 'spid')), rg = all(t).find(k => k.name === 'pRg');
    if (paras !== undefined && !(rg && !(num(rg.open, 'end') < paras))) continue;
    if (gone(t)) continue;
    /* what goes: the effect it is in, else the video, sound or sequence it starts */
    let q: Node | undefined = t; while (q && !(q.name === 'par' && cls(q))) q = q.up;
    if (!q) { q = t; while (q && !/^(audio|video|seq)$/.test(q.name)) q = q.up; }
    /* (a movement outside any effect: itself) */
    if (!q) { q = t; while (q && !/^(set|cmd|anim\w*)$/.test(q.name)) q = q.up; }
    if (!q) return { xml: '', lost: Math.max(1, all(root).filter(cls).length) };
    cut.add(q); lost++;
  }
  /* a build listed for a shape that is gone */
  for (const n of all(root)) if (/^bld/.test(n.name) && n.name !== 'bldLst' && n.up?.name === 'bldLst' && !shapes.has(num(n.open, 'spid'))) cut.add(n);
  if (!cut.size) return { xml, lost: 0 };
  /* what holds nothing any more goes with it, up to the whole */
  for (const n of [...cut]) for (let q = n.up; q; q = q.up) {
    if (/^(childTnLst|subTnLst|bldLst|tnLst)$/.test(q.name)) { if (q.kids.length && q.kids.every(k => cut.has(k))) cut.add(q); }
    else if (q.name === 'cTn') { if (q.kids.some(k => k.name === 'childTnLst' && cut.has(k)) && q.up) cut.add(q.up); }
  }
  if (all(root).some(n => n.name === 'tnLst' && cut.has(n)) || !all(root).some(n => n.name === 'tnLst')) return { xml: '', lost };
  /* a click whose first effect went starts with the one after it */
  for (const n of cut) if (cls(n) && n.kids.some(k => /\snodeType="clickEffect"/.test(k.open)) && !gone(n.up!)) {
    let top: Node | undefined = n.up; while (top && !(top.name === 'par' && top.up?.up && /\snodeType="(mainSeq|interactiveSeq)"/.test(top.up.up.open))) top = top.up;
    const first = top && all(top).find(k => k.name === 'cTn' && /\spresetClass="/.test(k.open) && !gone(k)); if (first) click.add(first);
  }
  let out = '', at = 0;
  for (const n of all(root)) {
    if (n.from < at) continue;
    if (cut.has(n)) { out += xml.slice(at, n.from); at = n.to; }
    else if (click.has(n)) { out += xml.slice(at, n.from) + n.open.replace(/(\snodeType=")(?:with|after)Effect"/, '$1clickEffect"'); at = n.from + n.open.length; }
  }
  return { xml: out + xml.slice(at), lost };
}

/** A slide's shapes by id, each with the paragraphs it holds. */
export function shapesOf(slide: string): Map<number, number> {
  const out = new Map<number, number>(), tree = /<((?:[\w-]+:)?)spTree\b[^>]*>[\s\S]*<\/\1spTree>/.exec(slide)?.[0] ?? '';
  for (const n of all(nodes(tree))) {
    if (n.name !== 'cNvPr') continue;
    const sp = n.up?.up, body = sp?.kids.find(k => k.name === 'txBody');
    out.set(num(n.open, 'id'), body ? body.kids.filter(k => k.name === 'p').length : 0);
  }
  return out;
}

const TIMING = /<((?:[\w-]+:)?)timing\b(?:[^>]*\/>|[^>]*>[\s\S]*?<\/\1timing>)/g;
const TRANS = /<((?:[\w-]+:)?)transition\b(?:[^>]*\/>|[^>]*>[\s\S]*?<\/\1transition>)/;
const ALT = /<((?:[\w-]+:)?)AlternateContent\b[^>]*>[\s\S]*?<\/\1AlternateContent>/g;
/** A slide of the file with its show as set here: `timing` and `transition` from the new slide when they were changed
 *  here (else the original's, less the steps of shapes that are gone), and the rehearsed time. */
export function showIn(slide: string, fresh: string, set: { builds?: boolean; transition?: boolean; secs?: number }): { xml: string; lost: number } {
  const end = /<\/(?:[\w-]+:)?cSld>/.exec(slide); if (!end) return { xml: slide, lost: 0 };
  const cut = end.index + end[0].length, head = slide.slice(0, cut), pre = /<((?:[\w-]+:)?)cSld\b/.exec(slide)?.[1] ?? 'p:';
  let tail = slide.slice(cut), lost = 0;
  const fEnd = /<\/p:cSld>/.exec(fresh), fTail = fEnd ? fresh.slice(fEnd.index) : '', mine = (x: string) => x.replace(/<(\/?)p:/g, `<$1${pre}`);
  /* right after the colour mapping, then the transition, then the timing: the order PowerPoint keeps */
  const after = (re: RegExp, add: string) => { const m = re.exec(tail); tail = m ? tail.slice(0, m.index + m[0].length) + add + tail.slice(m.index + m[0].length) : add + tail; };
  const CLR = /<((?:[\w-]+:)?)clrMapOvr\b(?:[^>]*\/>|[^>]*>[\s\S]*?<\/\1clrMapOvr>)/;
  const drop = (name: string) => { tail = tail.replace(ALT, m => (new RegExp(`<(?:[\\w-]+:)?${name}\\b`).test(m) ? '' : m)).replace(name === 'timing' ? TIMING : TRANS, ''); };
  const altOf = (x: string, re: RegExp) => [...x.matchAll(ALT)].find(m => re.test(m[0]))?.[0] ?? re.exec(x)?.[0] ?? '';
  if (set.transition) { drop('transition'); const tr = altOf(fTail, TRANS); if (tr) after(CLR, mine(tr)); }
  if (set.secs) {
    const ms = set.secs * 1000, now = num(TRANS.exec(tail)?.[0].split('>')[0] ?? '', 'advTm');
    if (Math.round(now / 1000) !== set.secs) {
      if (TRANS.test(tail)) tail = tail.replace(/<(?:[\w-]+:)?transition\b[^>]*?(?=\/?>)/g, m => `${m.replace(/\sadvTm="[^"]*"/, '')} advTm="${ms}"`);
      else after(CLR, `<${pre}transition advTm="${ms}"/>`);
    }
  }
  if (set.builds) {
    drop('timing');
    const tm = fTail.match(TIMING)?.[0] ?? '';
    if (tm) after(TRANS.test(tail) ? ([...tail.matchAll(ALT)].some(m => TRANS.test(m[0])) ? new RegExp(ALT.source) : TRANS) : CLR, mine(tm));
  } else if (/<(?:[\w-]+:)?timing\b/.test(tail)) {
    const shapes = shapesOf(slide);
    tail = tail.replace(TIMING, m => { const p = pruneTiming(m, shapes); lost = Math.max(lost, p.lost); return p.xml; });
    /* (nothing is left to choose between) */
    tail = tail.replace(ALT, m => (/<(?:[\w-]+:)?(Choice|Fallback)\b[^>]*>\s*</.test(m) && !/<(?:[\w-]+:)?(timing|transition)\b/.test(m) ? '' : m));
  }
  return { xml: head + tail, lost };
}
