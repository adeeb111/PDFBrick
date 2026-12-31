// The Memory window of Ask PDFBrick: everything it keeps, each part with a bar against its budget, every entry
// shown in full and removable, each part clearable. Nothing here leaves this computer.
import { esc } from '../core/esc';
import { en, enN } from './en';
import { taughtAnswers, forgetAnswer } from './taught';
import { usage, clearPart, glossary, unteach, teach, pins, unpin, RAM_BUDGET, learningOn, setLearning, used, unuse, type Part } from './memory';
import { memory, lessons, forget, unlearn } from './agent';
import { labelOf } from './understand';
import { told, forget as unsay } from './voice';
import { sayDate } from './talk';
import { usualList, forgetUsual } from './usual';
import { describe, resetStyle } from './style';
import { know, forgetKnow } from './knowledge';
import { forgetThread, keepThread, threadKept } from './thread';
import { keepPeople, setKeepPeople } from './moves';
import { noticed, forgetNote, mutedRules, mute, ratings, resetRule, RULE_LABEL, type Rule } from './notice';

const NAME: Record<Part, () => string> = { used: () => en('Answers you opened'), glossary: () => en('Your words'), pins: () => en('Pinned answers'), flows: () => en('Flows it learned'), lessons: () => en('Words it learned'), thread: () => en('Chat'), life: () => en('What you told me'), answers: () => en('Answers you taught') };
const kb = (n: number) => n < 1024 * 1024 ? `${n ? Math.max(1, Math.round(n / 1024)) : 0} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`;
const bar = (used: number, budget: number) => { const p = Math.min(100, Math.round((used / budget) * 100)); return `<span class="membar" role="img" aria-label="${esc(en('{p}% of its budget', { p }))}"><i style="width:${p}%"></i></span><small>${esc(kb(used))} / ${esc(kb(budget))}</small>`; };

export function openMemory(changed: () => void) {
  document.querySelector('.memdlg')?.closest('.dialog-wrap')?.remove();
  const wrap = document.createElement('div');
  wrap.className = 'dialog-wrap';
  document.body.append(wrap);
  const draw = async () => {
    const u = usage(), by = (p: Part) => u.find(x => x.part === p)!;
    const { ramUsed } = await import('./find'), ram = ramUsed();
    const docs = await (await import('./ask-docs')).indexDocs().catch(() => []), { staleWhy } = await import('./graph');
    await (await import('./knowledge')).loadKnow();
    const head = (p: Part) => `<div class="memhead"><b>${esc(NAME[p]())}</b>${bar(by(p).used, by(p).budget)}<button class="secondary press" data-clearpart="${p}" ${by(p).count ? '' : 'disabled'}>${esc(en('Clear'))}</button></div>`;
    wrap.innerHTML = `<div class="dialog memdlg" role="dialog" aria-modal="true" aria-label="${esc(en('Memory'))}"><h2>${esc(en('Memory'))}</h2>
      <p class="hint">${esc(en('Kept on this computer only. Each part has a budget; the oldest entries go first when one is full. Your words and pinned answers are only removed by you.'))}</p>
      <label class="memlearn"><input type="checkbox" role="switch" data-learning ${learningOn() ? 'checked' : ''}><span><b>${esc(en('Learn from what you do'))}</b><small>${esc(en('Remembers the flows you run, the words you use, and which files answered your questions, so it matches better next time.'))}</small></span></label>
      <section>${head('used')}
        <ul class="memlist">${used().slice().reverse().map(u => `<li><span><b>${esc(u.q)}</b><br><small>${esc(u.name)}${u.page ? ` · ${esc(en('page {n}', { n: u.page }))}` : ''} · ${esc(u.wrong ? en('marked not right: left out') : enN(u.times, 'opened {n} time', 'opened {n} times'))}</small></span><button class="iconbtn press" data-unuse="${u.at}" aria-label="${esc(en('Forget'))}">✕</button></li>`).join('') || `<li class="hint">${esc(en('When you open the file an answer came from, it is remembered here.'))}</li>`}</ul></section>
      <section><div class="memhead"><b>${esc(en('Learned from your files'))}</b></div>
        <ul class="memlist">${(() => { const k = know(); return k ? `<li><span>${esc(en('{f} facts from sheets and text · {d} word meanings · {n} names · {q} lines from {b} books', { f: k.facts.length.toLocaleString('en-US'), d: Object.keys(k.defs).length.toLocaleString('en-US'), n: Object.keys(k.names).length.toLocaleString('en-US'), q: k.quotes.length.toLocaleString('en-US'), b: String(k.books.length) }))}<br><small>${esc(en('Ask "who is…", "what does … mean", "tell me about…", "what do my books say about…".'))}</small></span><button class="secondary press" data-forgetknow>${esc(en('Forget'))}</button></li>` : `<li class="hint">${esc(en('Learned while the app is open, every 4 hours, gently.'))}</li>`; })()}</ul></section>
      <section><div class="memhead"><b>${esc(en('How we talk'))}</b></div>
        <ul class="memlist"><li><span>${esc(describe() ?? en('Not shaped yet. Say "keep it short", "be more casual", "say bills, not invoices" or "don\'t say that again".'))}</span>${describe() ? `<button class="secondary press" data-resetstyle>${esc(en('Reset'))}</button>` : ''}</li>
        <li><span>${esc(threadKept() ? en('What we talked about: kept 30 days, numbers and emails masked, so Ask can follow up once.') : en('What we talked about: not kept.'))}</span>${threadKept() ? `<button class="secondary press" data-forgetthread>${esc(en('Forget'))}</button><button class="secondary press" data-keepthread="off">${esc(en('Stop keeping'))}</button>` : `<button class="secondary press" data-keepthread="on">${esc(en('Keep'))}</button>`}</li>
        <li><span>${esc(en('People you mention: {how}', { how: keepPeople() === 'always' ? en('remembered') : keepPeople() === 'never' ? en('never remembered') : en('asked first') }))}</span><button class="secondary press" data-keeppeople>${esc(en('Change'))}</button></li></ul></section>
      <section><div class="memhead"><b>${esc(en('Noticed'))}</b></div>
        <ul class="memlist">${noticed().slice().reverse().map(n => `<li><span>${esc(n.text)}<br><small>${esc(n.files.map(f => f.name).join(', '))}</small></span><button class="iconbtn press" data-unnote="${esc(n.id)}" aria-label="${esc(en('Forget'))}">✕</button></li>`).join('') || `<li class="hint">${esc(en('What Ask notices in your files by itself shows here: at most one note every 4 hours.'))}</li>`}
        ${ratings().map(x => `<li><span>${esc(en(RULE_LABEL[x.rule]))}: ${esc(enN(x.good, '{n} useful', '{n} useful'))} · ${esc(enN(x.dull, '{n} not useful', '{n} not useful'))}</span><button class="secondary press" data-resetrule="${x.rule}">${esc(en('Reset'))}</button></li>`).join('')}
        ${mutedRules().map(r => `<li><span>${esc(en('Muted: {kind}', { kind: en(RULE_LABEL[r]) }))}</span><button class="secondary press" data-unmute="${r}">${esc(en('Turn on'))}</button></li>`).join('')}</ul></section>
      <section>${head('glossary')}
        <ul class="memlist">${glossary().map(g => `<li><span><b>${esc(g.term)}</b> → ${esc(g.means)}</span><button class="iconbtn press" data-unteach="${esc(g.term)}" aria-label="${esc(en('Remove'))}">✕</button></li>`).join('') || `<li class="hint">${esc(en('Say "PO means purchase order" in the chat, or add one here.'))}</li>`}</ul>
        <form class="memadd"><input data-term placeholder="${esc(en('Word'))}" aria-label="${esc(en('Word'))}"><input data-means placeholder="${esc(en('Means'))}" aria-label="${esc(en('Means'))}"><button class="secondary press">${esc(en('Add'))}</button></form></section>
      <section>${head('answers')}
        <ul class="memlist">${taughtAnswers().map(x => `<li><span><b>${esc(x.q)}</b> → ${esc(x.a)}</span><button class="iconbtn press" data-unanswer="${esc(x.q)}" aria-label="${esc(en('Remove'))}">✕</button></li>`).join('') || `<li class="hint">${esc(en('Say "when I ask that, say …" in the chat. Ask uses it only for that question, and only after its own answers about PDFBrick.'))}</li>`}</ul></section>
      <section>${head('life')}
        <ul class="memlist">${told(sayDate).map(x => `<li><span>${esc(x.label)}</span><button class="iconbtn press" data-unsay="${esc(x.q)}" aria-label="${esc(en('Remove'))}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></li>`).join('') || `<li class="hint">${esc(en('Nothing yet. Tell Ask your name, a date to remember, or the words to use.'))}</li>`}</ul></section>
      <section><div class="memhead"><b>${esc(en('Your usual choices'))}</b><span class="grow"></span><button class="secondary press" data-forgetusual ${usualList().length ? '' : 'disabled'}>${esc(en('Clear'))}</button></div>
        <ul class="memlist">${usualList().map(u => `<li><span>${esc(u.tool)} · ${esc(u.field)}: <b>${esc(u.value)}</b></span></li>`).join('') || `<li class="hint">${esc(en('Nothing yet. A choice you make 3 times in a tool\'s options becomes its starting choice, marked "Your usual".'))}</li>`}</ul></section>
      <section>${head('pins')}
        <ul class="memlist">${pins().map(p => `<li><span><b>${esc(p.q)}</b><br>${esc(p.text.slice(0, 200))}<br><small>${esc(p.cites.map(c => c.name).join(', '))}</small>${(() => { const w = staleWhy(p, docs); return w ? `<br><small class="chatwarn">${esc(en(w.why === 'changed' ? 'Out of date: {name} changed. Not used until pinned again.' : w.why === 'replaced' ? 'Out of date: {name} has a newer version. Not used until pinned again.' : 'Out of date: {name} is gone. Not used until pinned again.', { name: w.name }))}</small>` : ''; })()}</span><button class="iconbtn press" data-unpin="${p.at}" aria-label="${esc(en('Unpin'))}">✕</button></li>`).join('') || `<li class="hint">${esc(en('Pin an answer with its pin button to keep it here.'))}</li>`}</ul></section>
      <section>${head('flows')}
        <ul class="memlist">${memory().map(m => `<li><span><b>${esc(m.asked)}</b><br><small>${esc(m.steps.map(s => en(labelOf(s.step))).join(' → '))} · ${esc(enN(m.times, 'used {n} time', 'used {n} times'))}</small></span><button class="iconbtn press" data-forget="${esc(m.asked)}" aria-label="${esc(en('Forget'))}">✕</button></li>`).join('') || `<li class="hint">${esc(en('Flows you run are remembered here.'))}</li>`}</ul></section>
      <section>${head('lessons')}
        <ul class="memlist">${lessons().map(l => `<li><span><b>${esc(l.word)}</b> → ${esc(en(labelOf(l.brick)))} <small>${esc(enN(l.votes, '{n} vote', '{n} votes'))}</small></span><button class="iconbtn press" data-unlearn="${esc(l.word)}" data-brick="${esc(l.brick)}" aria-label="${esc(en('Forget'))}">✕</button></li>`).join('') || `<li class="hint">${esc(en('When you add a brick to a flow it proposed, it learns the word you used.'))}</li>`}</ul></section>
      <section>${head('thread')}<p class="hint">${esc(enN(by('thread').count, '{n} message', '{n} messages'))}</p></section>
      <section><div class="memhead"><b>${esc(en('Working memory'))}</b>${bar(ram.pieces + ram.meaning, RAM_BUDGET.pieces + RAM_BUDGET.meaning)}<button class="secondary press" data-freeram>${esc(en('Free now'))}</button></div><p class="hint">${esc(en('Pieces of your files read for search, while PDFBrick is open.'))}</p></section>
      <div data-mindbot></div>
      <div class="row"><span class="grow"></span><button class="secondary press" data-x>${esc(en('Close'))}</button></div></div>`;
    /* trial: MindBot's own part, when it has been used on this PC (src/mindbot/mind-ui.ts) */
    const mbox = wrap.querySelector<HTMLElement>('[data-mindbot]');
    if (mbox) void import('../mindbot/mind-ui').then(m => m.fillMind(mbox)).catch(() => undefined);
  };
  void draw();
  const close = () => { wrap.remove(); removeEventListener('keydown', keys, true); };
  const keys = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } };
  addEventListener('keydown', keys, true);
  wrap.addEventListener('change', e => { const c = e.target as HTMLInputElement; if (c.matches('[data-learning]')) { setLearning(c.checked); void draw(); } });
  wrap.addEventListener('submit', e => {
    e.preventDefault();
    const term = wrap.querySelector<HTMLInputElement>('[data-term]')!.value, means = wrap.querySelector<HTMLInputElement>('[data-means]')!.value;
    if (term.trim() && means.trim()) { teach(term, means); void draw(); }
  });
  wrap.addEventListener('click', async e => {
    const el = e.target as HTMLElement;
    if (el === wrap || el.closest('[data-x]')) { close(); return; }
    const b = el.closest<HTMLElement>('button'); if (!b || b.closest('[data-mindbot]')) return;
    const ds = b.dataset;
    if (ds.clearpart) { clearPart(ds.clearpart as Part); if (ds.clearpart === 'thread') changed(); }
    else if (ds.unteach) unteach(ds.unteach);
    else if (ds.unanswer) forgetAnswer(ds.unanswer);
    else if (ds.unpin) unpin(Number(ds.unpin));
    else if (ds.unnote) forgetNote(ds.unnote);
    else if (ds.resetstyle !== undefined) resetStyle();
    else if (ds.forgetknow !== undefined) forgetKnow();
    else if (ds.forgetthread !== undefined) forgetThread();
    else if (ds.keepthread) keepThread(ds.keepthread === 'on');
    else if (ds.keeppeople !== undefined) setKeepPeople(({ ask: 'always', always: 'never', never: 'ask' } as const)[keepPeople()]);
    else if (ds.unmute) mute(ds.unmute as Rule, false);
    else if (ds.resetrule) resetRule(ds.resetrule as Rule);
    else if (ds.unsay) unsay(ds.unsay);
    else if (ds.forgetusual !== undefined) forgetUsual();
    else if (ds.unuse) unuse(Number(ds.unuse));
    else if (ds.forget) forget(ds.forget);
    else if (ds.unlearn && ds.brick) unlearn(ds.unlearn, ds.brick);
    else if (ds.freeram !== undefined) (await import('./find')).freeRam();
    else return;
    void draw();
  });
}
