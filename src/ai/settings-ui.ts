/* Settings ▸ Intelligence: how much PDFBrick may use AI. Strict offline (the default), a model on this PC or network,
   or the person's own provider account. What each choice allows is listed beside it, and the parts that never change
   (no automatic uploads, no telemetry, editing offline) say so. Also: PDFBrick's tools for AI apps on this PC (MCP). */
import { onLinux } from '../core/system';
import { agentOn, aiSwitch, askMuted, setAiSwitch, type AiSwitch } from './switch';
import { state, refresh } from '../app/state';
import { esc, toast } from '../app/dom';
import { fromDesktop } from '../app/native';
import { t, tn } from '../i18n/i18n';
import { savePrefs, applyPrefs, type Prefs } from '../ui/settings';
import { PROVIDERS, LOCAL_URL, onlyNow, target, desktopApp, keyState as askKey, saveKey, listModels, complete, addressProblem, notReady, allowedAddresses, forgetAddress, askFirst, loadAskFirst, setAskFirst } from './client';

const MODES: { id: Prefs['aiMode'] | 'agent'; name: () => string; tag: () => string; line: () => string; icon: string }[] = [
  { id: 'offline', name: () => t('Strict offline'), tag: () => t('Default'), line: () => t('No AI. Nothing connects to the internet.'), icon: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>' },
  { id: 'local', name: () => t('Local AI'), tag: () => t('Private'), line: () => t('A model on this PC or your network, such as Ollama or LM Studio.'), icon: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>' },
  { id: 'connected', name: () => t('Connected'), tag: () => t('Your key'), line: () => t('Your own Anthropic, OpenAI or Gemini key. You choose if it asks before sending.'), icon: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18"/>' },
  { id: 'agent', name: () => t('Your agent'), tag: () => 'MCP', line: () => t('An AI app, such as Claude Desktop, uses PDFBrick’s tools. Ask stays and answers offline.'), icon: '<rect x="4" y="8" width="16" height="11" rx="3"/><path d="M12 8V4M9 13h.01M15 13h.01M2 13v2M22 13v2"/>' },
];

const aiSwitchHtml = (): string => {
  /* (your agent is one of the choices under Ask, as at the top of Ask itself; a position of its own only while Ask is muted) */
  const m = aiSwitch(), pos = (['off', 'ask', 'mcp'] as AiSwitch[]).filter(x => (x === 'mcp' ? desktopApp() && askMuted() : !(askMuted() && x === 'ask')));
  const shown: AiSwitch = m === 'mcp' && !askMuted() ? 'ask' : m;
  const name: Record<AiSwitch, string> = { off: t('Off'), ask: t('Ask'), mcp: t('AI apps (MCP)') };
  return `<div class="aiswitch" role="radiogroup" aria-label="${esc(t('AI'))}" style="--n:${pos.length};--at:${pos.indexOf(shown)}"><span class="aiknob" aria-hidden="true"></span>${pos.map(x => `<button role="radio" class="press" data-aiswitch="${x}" aria-checked="${x === shown}">${esc(name[x])}</button>`).join('')}</div>
    <p class="hint packs-hint" data-aiswitchsaid>${esc(m === 'off' ? t('All AI is off: Ask, learning from your files, the Writing Assistant and AI apps (MCP).') : m === 'mcp' ? t('Ask is on and answers offline. Your agent can use PDFBrick’s tools.') : target() && !notReady() ? t('Ask answers with {name}. AI apps (MCP) are off.', { name: target()!.name }) : t('Ask works offline on this PC. AI apps (MCP) are off.'))}</p>`;
};
export function intelligenceHtml(): string {
  const p = state.prefs;
  if (!desktopApp()) return `<h1 class="packs-h" id="set-intelligence">${esc(t('Intelligence'))}</h1>${aiSwitchHtml()}<p class="hint packs-hint">${esc(t('The Writing Assistant and AI apps (MCP) are in the PDFBrick app for Windows, where keys stay in the system keychain. This web version has no AI and no network.'))}</p>`;
  const pill = (on: boolean | 'later' | 'never' | 'always', what?: string) => `<span class="pill${on === true || on === 'always' ? ' on' : ''}">${esc(what ?? (on === true ? t('On') : on === 'later' ? t('Later') : on === 'never' ? t('Never') : on === 'always' ? t('Always offline') : t('Off')))}</span>`;
  const agent = agentOn();
  const rows: [string, string, string][] = [
    [t('Local AI connection'), t('Talk to a model at an address on this PC or network.'), pill(!agent && p.aiMode === 'local')],
    [t('External AI providers'), t('Send your questions, and the text they need, to your provider.'), pill(!agent && p.aiMode === 'connected')],
    [t('Internet research'), t('Look things up to check facts.'), pill('later')],
    [t('Automatic document uploads'), agent ? t('PDFBrick never sends a file. What your agent reads goes to its own app.') : t('PDFBrick never sends a file, only text you ask about.'), pill('never')],
    [t('Telemetry'), t('PDFBrick sends no usage data.'), pill('never')],
    [t('Core document editing'), t('Works the same in every mode.'), pill('always')],
  ];
  const local = !agent && p.aiMode === 'local', conn = !agent && p.aiMode === 'connected', custom = conn && p.aiProvider === 'custom';
  const now = agent ? 'agent' : p.aiMode;
  const mcp = `<h1 class="packs-h">${esc(t('AI apps on this PC (MCP)'))}</h1>
    <p class="hint packs-hint">${esc(t('Claude Desktop, VS Code and other AI apps can use PDFBrick’s tools on your files, offline. Add this to the app’s MCP settings:'))}</p>
    <pre class="aimcp" dir="ltr" data-mcp>…</pre><div class="row"><button class="secondary press" data-mcpcopy>${esc(t('Copy'))}</button></div>
    <p class="hint packs-hint">${esc(t('This keeps the AI app to your Documents folder. Change the path for another folder.'))}</p>
    <h1 class="packs-h">${esc(t('Teach your AI app'))}</h1>
    <p class="hint packs-hint">${esc(t('A skill file shows it how to use PDFBrick. With it, the app uses PDFBrick’s command line, which isn’t kept to one folder.'))}</p>
    <div class="kept airows">${SKILL_APPS.map(([id, name, where]) => `<div class="pack"><div><p class="lbl">${esc(name)}</p><p class="hint" dir="ltr">${esc(where)}</p></div><button class="secondary press" data-skill="${id}" disabled>${esc(t('Add'))}</button></div>`).join('')}</div>`;
  const hide = aiSwitch() === 'off' || !desktopApp() ? '' : `<h1 class="packs-h">${esc(t('Words AI never sees'))}</h1>
    <p class="hint packs-hint">${esc(t('Names, amounts or anything else, one per line. PDFBrick sends a mark in their place and puts the words back afterwards.'))}</p>
    <textarea class="aihide" data-aihide rows="4" spellcheck="false" dir="auto" aria-label="${esc(t('Words AI never sees'))}" disabled></textarea>
    <div class="row"><button class="secondary press" data-aihidesave disabled>${esc(t('Save'))}</button><span class="hint" data-aihidden aria-live="polite"></span></div>
    <p class="hint packs-hint">${esc(t('PDFBrick covers them in page pictures too. An AI app that opens a file by itself, without PDFBrick, still sees them.'))}</p>`;
  return `<h1 class="packs-h" id="set-intelligence">${esc(t('Intelligence'))}</h1>${aiSwitchHtml()}
    ${aiSwitch() !== 'off' && !askMuted() ? `<p class="hint packs-hint">${esc(t('Choose how much PDFBrick may use AI. Editing always works offline.'))}</p>
    <div class="aimodes" role="radiogroup" aria-label="${esc(t('Intelligence'))}">${MODES.map(m => `<button role="radio" class="aimode press" data-aimode="${m.id}" aria-checked="${now === m.id}" tabindex="${now === m.id ? 0 : -1}"><span class="aimh"><svg viewBox="0 0 24 24" aria-hidden="true">${m.icon}</svg><b>${esc(m.name())}</b><span class="pill">${esc(m.tag())}</span></span><span class="hint">${esc(m.line())}</span></button>`).join('')}</div>
    ${local || conn ? `<div class="aiconn">
      ${conn ? `<label class="lbl">${esc(t('Provider'))}<select data-aiset="aiProvider">${(Object.keys(PROVIDERS) as Prefs['aiProvider'][]).map(k => `<option value="${k}"${p.aiProvider === k ? ' selected' : ''}>${esc(k === 'custom' ? t('Other (OpenAI-compatible)') : PROVIDERS[k])}</option>`).join('')}</select></label>` : ''}
      ${local ? `<label class="lbl">${esc(t('Address'))}<input data-aiset="aiLocalUrl" dir="ltr" value="${esc(p.aiLocalUrl)}" placeholder="${LOCAL_URL}" spellcheck="false"></label>` : ''}
      ${custom ? `<label class="lbl">${esc(t('Address'))}<input data-aiset="aiCustomUrl" dir="ltr" value="${esc(p.aiCustomUrl)}" placeholder="https://…/v1" spellcheck="false"></label>` : ''}
      ${conn ? `<label class="lbl">${esc(t('API key'))}<span class="aikeyrow"><input type="password" data-aikey dir="ltr" autocomplete="off" spellcheck="false" placeholder="${esc(t('Paste your key'))}"><button class="secondary press" data-savekey>${esc(t('Save key'))}</button><button class="secondary press" data-dropkey hidden>${esc(t('Remove'))}</button></span><small data-keystate></small></label>` : ''}
      <label class="lbl">${esc(t('Model'))}<span class="aikeyrow"><input data-aiset="${local ? 'aiLocalModel' : 'aiModel'}" dir="ltr" list="ai-models" value="${esc(local ? p.aiLocalModel : p.aiModel)}" placeholder="${esc(conn && p.aiProvider === 'anthropic' ? 'claude-sonnet-5-5' : t('Find models to pick one'))}" spellcheck="false"><button class="secondary press" data-models>${esc(t('Find models'))}</button></span><datalist id="ai-models"></datalist></label>
      <div class="row"><button class="secondary press" data-aitest>${esc(t('Test'))}</button><span class="hint" data-aistatus aria-live="polite"></span></div>${target()?.leaves ? `<label class="aifirst"><input type="checkbox" role="switch" data-askfirst ${askFirst() ? 'checked' : ''}><span>${esc(t('Ask before sending text from my files'))}<small>${esc(t('On: you see that text and press Send. Off: everything goes without asking. A message with nothing from your files never asks.'))}</small></span></label>` : ''}<div data-allowed></div></div>` : ''}
    ${agent ? mcp : ''}
    <div class="kept airows">${rows.map(([n, h, r]) => `<div class="pack"><div><p class="lbl">${esc(n)}</p><p class="hint">${esc(h)}</p></div>${r}</div>`).join('')}</div>
    <p class="hint ailock"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>${esc(agent ? t('PDFBrick sends nothing. Your agent can read the files you allow it, and its app may send that text to its own provider.') : !target()?.leaves ? t('Nothing leaves this computer with the choice above. Keys stay in the system keychain.') : askFirst() ? t('Text from your files leaves this computer only after you see it and press Send. Keys stay in the system keychain.') : t('Your questions and the text they need go to your provider without asking. Keys stay in the system keychain.'))}</p>
    ` : agent ? mcp : ''}${hide}`;
}

/** The apps that read skills: Claude Code from its own folder, the others from one they share (skill.rs). */
const SKILL_APPS = [['claude', 'Claude Code', '~/.claude/skills'], ['agents', 'Codex, Cursor, Gemini CLI', '~/.agents/skills']] as const;

export function wireIntelligence(root: HTMLElement, redraw: () => void) {
  /* the AI switch: one tap, and Ask, its learning, the Writing Assistant and your agent follow at once */
  const sws = [...root.querySelectorAll<HTMLElement>('[data-aiswitch]')];
  sws.forEach((b, i) => {
    b.addEventListener('click', () => { if (b.getAttribute('aria-checked') === 'true') return; void setAiSwitch(b.dataset.aiswitch as AiSwitch).then(() => { redraw(); refresh('chrome'); }); });
    b.addEventListener('keydown', e => { const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!step) return; e.preventDefault(); sws[(i + step + sws.length) % sws.length].click(); });
  });
  if (!desktopApp()) return;
  const set = (k: keyof Prefs, v: string) => { (state.prefs as unknown as Record<string, unknown>)[k] = v; savePrefs(state.prefs); applyPrefs(state.prefs); };
  const status = (s: string, bad = false) => { const el = root.querySelector<HTMLElement>('[data-aistatus]'); if (el) { el.textContent = s; el.classList.toggle('bad', bad); } };
  const modes = [...root.querySelectorAll<HTMLElement>('[data-aimode]')];
  modes.forEach((b, i) => b.addEventListener('keydown', e => {
    const rtl = getComputedStyle(b).direction === 'rtl', step = { ArrowRight: rtl ? -1 : 1, ArrowDown: 1, ArrowLeft: rtl ? 1 : -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault(); modes[(i + step + modes.length) % modes.length].click();
    requestAnimationFrame(() => root.querySelector<HTMLElement>('[data-aimode][aria-checked="true"]')?.focus());
  }));
  root.querySelectorAll<HTMLElement>('[data-aimode]').forEach(b => b.addEventListener('click', async () => {
    const to = b.dataset.aimode!;
    if (to === 'agent') await setAiSwitch('mcp'); else if (!agentOn() || await setAiSwitch('ask')) set('aiMode', to);
    redraw(); refresh('chrome'); document.getElementById('set-intelligence')?.scrollIntoView({ block: 'start' }); }));
  root.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-aiset]').forEach(el => el.addEventListener('change', () => {
    const k = el.dataset.aiset as keyof Prefs, v = el.value.trim();
    /* an address checked before it is kept */
    if (k === 'aiLocalUrl' || k === 'aiCustomUrl') { const bad = addressProblem(k === 'aiLocalUrl' ? 'local' : 'custom', v); if (bad && v) { status(bad, true); return; } status(''); }
    set(k, v);
    /* another provider: its own models, so the model chosen for the last one goes */
    if (k === 'aiProvider') set('aiModel', '');
    if (el.tagName === 'SELECT') { redraw(); document.getElementById('set-intelligence')?.scrollIntoView({ block: 'start' }); }
  }));
  /* (the desktop app keeps this one; drawn again when it stands differently) */
  const was = askFirst(); void loadAskFirst().then(now => { if (now !== was && root.isConnected) redraw(); });
  root.querySelector<HTMLInputElement>('[data-askfirst]')?.addEventListener('change', async e => {
    const box = e.target as HTMLInputElement;
    try { box.checked = await setAskFirst(box.checked); redraw(); } catch (err) { box.checked = !box.checked; toast(String(err), 'bad'); }
  });
  const keyState = async () => { const el = root.querySelector<HTMLElement>('[data-keystate]'); if (!el) return; const tg = target(); const has = tg ? await askKey(tg.provider) : false; el.textContent = has === null ? t('The password store does not answer, so PDFBrick cannot tell whether a key is saved.') : has && tg && onlyNow.has(tg.provider) ? t('The key is kept until you close PDFBrick.') : has ? t('A key is saved in the system keychain.') : t('No key saved yet.'); const drop = root.querySelector<HTMLElement>('[data-dropkey]'); if (drop) drop.hidden = has === false; };
  void keyState();
  root.querySelector('[data-savekey]')?.addEventListener('click', async () => {
    const tg = target(), input = root.querySelector<HTMLInputElement>('[data-aikey]')!;
    if (!tg) return;
    if (!input.value.trim()) { toast(t('Paste the key first.'), 'bad'); input.focus(); return; }
    try { const kept = await saveKey(tg.provider, input.value); input.value = ''; toast(kept === 'first' ? t('Key saved. This account had no password store, so your desktop made one: other apps can keep passwords in it too.') : kept ? t('Key saved in the system keychain.') : t('No password store is open on this computer, so the key is kept only until you close PDFBrick.')); void keyState(); }
    catch (e) { toast(String(e), 'bad'); }
  });
  root.querySelector('[data-dropkey]')?.addEventListener('click', async () => {
    const tg = target(); if (!tg) return;
    try { toast(await saveKey(tg.provider, '') ? t('The key was removed from the system keychain.') : t('The key is gone. It was only in memory: no program on this computer keeps passwords.')); void keyState(); }
    catch (e) { toast(fromDesktop(e), 'bad'); void keyState(); }
  });
  /* addresses the person allowed once: shown, so one can be taken back */
  const allowed = async () => {
    const el = root.querySelector<HTMLElement>('[data-allowed]'); if (!el) return;
    const list = await allowedAddresses();
    el.innerHTML = list.length ? `<p class="lbl">${esc(t('Addresses you allowed'))}</p>${list.map((a, i) => `<div class="aikeyrow"><span dir="ltr">${esc(a.replace(/( · key [0-9a-f]{8})[0-9a-f]+$/, '$1'))}</span><button class="secondary press" data-forget="${i}">${esc(t('Remove'))}</button></div>`).join('')}` : '';
    el.querySelectorAll<HTMLElement>('[data-forget]').forEach(b => b.addEventListener('click', async () => {
      try { await forgetAddress(list[Number(b.dataset.forget)]); toast(t('Removed. PDFBrick asks again before it sends text there.')); void allowed(); }
      catch (e) { toast(String(e), 'bad'); }
    }));
  };
  void allowed();
  root.querySelector('[data-models]')?.addEventListener('click', async () => {
    const at = target(), bad = at && addressProblem(at.provider, at.address); if (bad) { status(bad, true); return; }
    status(t('Asking for models…'));
    try {
      const ids = await listModels();
      root.querySelector('#ai-models')!.innerHTML = ids.map(i => `<option value="${esc(i)}">`).join('');
      status(ids.length ? t('{n} models found: pick one in the Model box.', { n: ids.length }) : t('No models found.'), !ids.length);
      root.querySelector<HTMLInputElement>('[data-aiset="aiModel"], [data-aiset="aiLocalModel"]')?.focus();
      void allowed();
    } catch (e) { status(String((e as Error).message ?? e), true); }
  });
  root.querySelector('[data-aitest]')?.addEventListener('click', async () => {
    const tg = target(); if (!tg) return;
    const why = notReady(); if (why) { status(why, true); return; }
    status(t('Testing…'));
    /* (a test has nothing of the person's in it, so it is not shown first; stopped: nothing to say) */
    try { const a = await complete('Reply with the single word OK.', 'Test', undefined, undefined, undefined, { lane: 'test', chat: true }); if (a === null) { status(''); return; } status(a ? t('It works: the model answered.') : t('The model gave no answer.'), !a); void allowed(); }
    catch (e) { status(String((e as Error).message ?? e), true); }
  });
  const box = root.querySelector<HTMLTextAreaElement>('[data-aihide]'), keep = root.querySelector<HTMLButtonElement>('[data-aihidesave]');
  if (box && keep) void (async () => {
    const { invoke } = await import('@tauri-apps/api/core'), say = (s: string, bad = false) => { const e = root.querySelector<HTMLElement>('[data-aihidden]'); if (e) { e.textContent = s; e.classList.toggle('bad', bad); } };
    try { box.value = (await invoke<string[]>('ai_hidden_get')).join('\n'); } catch (e) { say(String(e), true); }
    box.disabled = keep.disabled = false;
    /* (what was left out, one letter alone or the same twice, is seen to be gone) */
    keep.addEventListener('click', () => void invoke<string[]>('ai_hidden_set', { words: box.value.split('\n') }).then(l => { box.value = l.join('\n'); say(l.length ? tn(l.length, '{n} hidden from AI.', '{n} hidden from AI.') : t('Nothing is hidden.')); }, e => say(String(e), true)));
  })();
  /* the skill file: Add, Update when it is an older one, Remove */
  root.querySelectorAll<HTMLButtonElement>('[data-skill]').forEach(b => void (async () => {
    const { invoke } = await import('@tauri-apps/api/core'), id = b.dataset.skill!; let now = 'none';
    const look = async () => { now = await invoke<string>('skill_state', { id }).catch(() => 'other'); b.disabled = now === 'other'; b.textContent = now === 'here' ? t('Remove') : now === 'old' ? t('Update') : now === 'other' ? t('Not PDFBrick’s') : t('Add'); };
    b.addEventListener('click', () => { const on = now !== 'here'; b.disabled = true; void invoke('skill_set', { id, on }).then(() => toast(on ? t('Added. Start a new chat in the app.') : t('Removed.')), e => toast(t(String(e)), 'bad')).then(look); });
    await look();
  })());
  void (async () => {
    const pre = root.querySelector<HTMLElement>('[data-mcp]'); if (!pre) return;
    const { invoke } = await import('@tauri-apps/api/core');
    const exe = await invoke<string>('ai_exe_path').catch(() => (onLinux() ? 'pdfbrick' : 'PDFBrick.exe'));
    const folder = await invoke<string | null>('ai_mcp_folder').catch(() => null) || (onLinux() ? '/home/you/Documents' : 'C:\\Work');
    pre.textContent = JSON.stringify({ mcpServers: { pdfbrick: { command: exe, args: ['mcp', '--folder', folder] } } }, null, 2);
    root.querySelector('[data-mcpcopy]')?.addEventListener('click', () => { void navigator.clipboard.writeText(pre.textContent ?? '').then(() => toast(t('Copied.')), () => toast(t('The clipboard is not available here.'), 'bad')); });
  })();
}
