/* Settings ▸ Intelligence: how much PDFBrick may use AI. Strict offline (the default), a model on this PC or network,
   or the person's own provider account. What each choice allows is listed beside it, and the parts that never change
   (no automatic uploads, no telemetry, editing offline) say so. Then Agentic AI: what AI agents, on this PC (MCP)
   and remote ones, may do through AppDoor, the one door (src/ai/appdoor.ts). */
import { aiSwitch, askMuted, setAiSwitch, type AiSwitch } from './switch';
import { doorMode, doorState, setDoor, addDoorFolder, removeDoorFolder, lastAsked, type DoorMode } from './door';
import { state, refresh } from '../app/state';
import { esc, toast } from '../app/dom';
import { t } from '../i18n/i18n';
import { savePrefs, applyPrefs, type Prefs } from '../ui/settings';
import { PROVIDERS, LOCAL_URL, target, desktopApp, hasKey, saveKey, listModels, complete, addressProblem, notReady, allowedAddresses, forgetAddress } from './client';

const MODES: { id: Prefs['aiMode']; name: () => string; tag: () => string; line: () => string; icon: string }[] = [
  { id: 'offline', name: () => t('Strict offline'), tag: () => t('Default'), line: () => t('No AI. Nothing connects to the internet.'), icon: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>' },
  { id: 'local', name: () => t('Local AI'), tag: () => t('Private'), line: () => t('A model on this PC or your network, such as Ollama or LM Studio.'), icon: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>' },
  { id: 'connected', name: () => t('Connected'), tag: () => t('Your key'), line: () => t('Your own Anthropic, OpenAI or Gemini key. You see each text before it is sent.'), icon: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18"/>' },
];

const aiSwitchHtml = (): string => {
  const m = aiSwitch(), pos = (['off', 'ask'] as AiSwitch[]).filter(x => !(askMuted() && x === 'ask'));
  const name: Record<AiSwitch, string> = { off: t('Off'), ask: t('Ask') };
  return `<div class="aiswitch" role="radiogroup" aria-label="${esc(t('AI'))}" style="--n:${pos.length};--at:${pos.indexOf(m)}"><span class="aiknob" aria-hidden="true"></span>${pos.map(x => `<button role="radio" class="press" data-aiswitch="${x}" aria-checked="${x === m}">${esc(name[x])}</button>`).join('')}</div>
    <p class="hint packs-hint" data-aiswitchsaid>${esc(m === 'off' ? t('All AI is off: Ask, learning from your files, the Writing Assistant and AI agents.') : t('Ask works offline on this PC.'))}</p>`;
};
export function intelligenceHtml(): string {
  const p = state.prefs;
  if (!desktopApp()) return `<h1 class="packs-h" id="set-intelligence">${esc(t('Intelligence'))}</h1>${aiSwitchHtml()}<p class="hint packs-hint">${esc(t('The Writing Assistant and AI apps (MCP) are in the PDFBrick app for Windows, where keys stay in the system keychain. This web version has no AI and no network.'))}</p>`;
  const pill = (on: boolean | 'later' | 'never' | 'always', what?: string) => `<span class="pill${on === true || on === 'always' ? ' on' : ''}">${esc(what ?? (on === true ? t('On') : on === 'later' ? t('Later') : on === 'never' ? t('Never') : on === 'always' ? t('Always offline') : t('Off')))}</span>`;
  const rows: [string, string, string][] = [
    [t('Local AI connection'), t('Talk to a model at an address on this PC or network.'), pill(p.aiMode === 'local')],
    [t('External AI providers'), t('Send the text you pick to your provider, after you see it.'), pill(p.aiMode === 'connected')],
    [t('Internet research'), t('Look things up to check facts.'), pill('later')],
    [t('Automatic document uploads'), t('PDFBrick never sends a file. You approve each text.'), pill('never')],
    [t('Telemetry'), t('PDFBrick sends no usage data.'), pill('never')],
    [t('Core document editing'), t('Works the same in every mode.'), pill('always')],
  ];
  const local = p.aiMode === 'local', conn = p.aiMode === 'connected', custom = conn && p.aiProvider === 'custom';
  const sw = aiSwitch();
  return `<h1 class="packs-h" id="set-intelligence">${esc(t('Intelligence'))}</h1>${aiSwitchHtml()}
    ${sw === 'ask' ? `<p class="hint packs-hint">${esc(t('Choose how much PDFBrick may use AI. Editing always works offline.'))}</p>
    <div class="aimodes" role="radiogroup" aria-label="${esc(t('Intelligence'))}">${MODES.map(m => `<button role="radio" class="aimode press" data-aimode="${m.id}" aria-checked="${p.aiMode === m.id}" tabindex="${p.aiMode === m.id ? 0 : -1}"><span class="aimh"><svg viewBox="0 0 24 24" aria-hidden="true">${m.icon}</svg><b>${esc(m.name())}</b><span class="pill">${esc(m.tag())}</span></span><span class="hint">${esc(m.line())}</span></button>`).join('')}</div>
    ${local || conn ? `<div class="aiconn">
      ${conn ? `<label class="lbl">${esc(t('Provider'))}<select data-aiset="aiProvider">${(Object.keys(PROVIDERS) as Prefs['aiProvider'][]).map(k => `<option value="${k}"${p.aiProvider === k ? ' selected' : ''}>${esc(k === 'custom' ? t('Other (OpenAI-compatible)') : PROVIDERS[k])}</option>`).join('')}</select></label>` : ''}
      ${local ? `<label class="lbl">${esc(t('Address'))}<input data-aiset="aiLocalUrl" dir="ltr" value="${esc(p.aiLocalUrl)}" placeholder="${LOCAL_URL}" spellcheck="false"></label>` : ''}
      ${custom ? `<label class="lbl">${esc(t('Address'))}<input data-aiset="aiCustomUrl" dir="ltr" value="${esc(p.aiCustomUrl)}" placeholder="https://…/v1" spellcheck="false"></label>` : ''}
      ${conn ? `<label class="lbl">${esc(t('API key'))}<span class="aikeyrow"><input type="password" data-aikey dir="ltr" autocomplete="off" spellcheck="false" placeholder="${esc(t('Paste your key'))}"><button class="secondary press" data-savekey>${esc(t('Save key'))}</button><button class="secondary press" data-dropkey hidden>${esc(t('Remove'))}</button></span><small data-keystate></small></label>` : ''}
      <label class="lbl">${esc(t('Model'))}<span class="aikeyrow"><input data-aiset="${local ? 'aiLocalModel' : 'aiModel'}" dir="ltr" list="ai-models" value="${esc(local ? p.aiLocalModel : p.aiModel)}" placeholder="${esc(conn && p.aiProvider === 'anthropic' ? 'claude-sonnet-5-5' : t('Find models to pick one'))}" spellcheck="false"><button class="secondary press" data-models>${esc(t('Find models'))}</button></span><datalist id="ai-models"></datalist></label>
      <div class="row"><button class="secondary press" data-aitest>${esc(t('Test'))}</button><span class="hint" data-aistatus aria-live="polite"></span></div><div data-allowed></div></div>` : ''}
    <div class="kept airows">${rows.map(([n, h, r]) => `<div class="pack"><div><p class="lbl">${esc(n)}</p><p class="hint">${esc(h)}</p></div>${r}</div>`).join('')}</div>
    <p class="hint ailock"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>${esc(t('Nothing leaves this computer until you see it and press Send. Keys stay in the system keychain.'))}</p>
    ` : ''}

    ${desktopApp() ? agenticHtml() : ''}`;
}

/* Agentic AI, in Intelligence: what AI agents may do through AppDoor (appdoor.ts). Off, Look, Act; the folders their commands
   are kept to; what to copy into the agent's MCP settings. */
const DOOR: DoorMode[] = ['off', 'look', 'act'];
function agenticHtml(): string {
  const m = doorMode(), name: Record<DoorMode, string> = { off: t('Off'), look: t('Look'), act: t('Act') };
  const said: Record<DoorMode, string> = { off: t('No AI agent can use PDFBrick.'), look: t('Agents can ask and read PDFs. They change nothing.'), act: t('Agents can also run tools that write new files. You allow each one here.') };
  return `<h1 class="packs-h" id="set-agentic">${esc(t('Agentic AI'))}</h1>
    <p class="hint packs-hint">${esc(t('AI agents on this PC, such as Claude Desktop or VS Code, can ask PDFBrick. MindBot answers from your files, offline, with the file and page.'))}</p>
    ${aiSwitch() === 'off' ? `<p class="hint packs-hint">${esc(t('All AI is off. Turn on Ask in Intelligence first.'))}</p>` : `<div class="aiswitch" role="radiogroup" aria-label="${esc(t('Agentic AI'))}" style="--n:3;--at:${DOOR.indexOf(m)}"><span class="aiknob" aria-hidden="true"></span>${DOOR.map(x => `<button role="radio" class="press" data-door="${x}" aria-checked="${x === m}" tabindex="${x === m ? 0 : -1}">${esc(name[x])}</button>`).join('')}</div>`}
    <p class="hint packs-hint">${esc(said[m])}</p>
    ${m === 'off' ? '' : `<p class="lbl">${esc(t('Folders agents may use'))}</p><div class="kept" data-doorfolders></div>
    <div class="row"><button class="secondary press" data-dooradd>${esc(t('Add folder'))}</button></div>
    <p class="hint packs-hint">${esc(t('Add this to the AI agent’s MCP settings, then restart that app:'))}</p>
    <div class="row" role="tablist" data-mcpapps></div><p class="hint" dir="ltr" data-mcpfile></p>
    <pre class="aimcp" dir="ltr" data-mcp>…</pre><div class="row"><button class="secondary press" data-mcpcopy>${esc(t('Copy'))}</button></div>
    <p class="hint packs-hint" data-doorlast></p>
    <p class="lbl" id="set-remote">${esc(t('Remote agents'))}</p>
    <p class="hint packs-hint">${esc(t('Agents on other computers you add here, each by its name and key. Off until you turn it on; they get PDFBrick’s commands, never its shell, and each change still waits for your yes on this PC.'))}</p>
    <label class="row"><input type="checkbox" data-remote> ${esc(t('Remote agents'))}</label>
    <label class="row"><input type="checkbox" data-remotepersonal> ${esc(t('Allow personal data'))}</label>
    <div class="kept" data-remotelist></div>
    <div class="row"><input data-remotename aria-label="${esc(t('Name'))}" placeholder="${esc(t('Name'))}"><input data-remotekey dir="ltr" aria-label="${esc(t('Key'))}" placeholder="${esc(t('Key'))}">
    <button class="secondary press" data-remoteadd>${esc(t('Add controller'))}</button></div>`}
    ${aiSwitch() === 'off' ? '' : `<p class="lbl" id="set-askapps">${esc(t('Apps Ask can use'))}</p>
    <p class="hint packs-hint">${esc(t('Other apps on this PC with an MCP server, for Ask’s Connect mode. Look runs only what the app says only reads; Act may also change something, each time after your Allow.'))}</p>
    <div class="kept" data-askapps></div>
    <div class="row"><input data-askappname aria-label="${esc(t('Name'))}" placeholder="${esc(t('Name'))}"><input data-askappargs dir="ltr" aria-label="${esc(t('Arguments'))}" placeholder="${esc(t('Arguments (optional)'))}">
    <select data-askappaccess aria-label="${esc(t('Access'))}"><option value="look">${esc(t('Look'))}</option><option value="act">${esc(t('Act'))}</option></select>
    <button class="secondary press" data-askappadd>${esc(t('Add app…'))}</button></div>`}`;
}
/* Apps Ask can use: the list, and an app added with its program picked in the system's file picker (apps.rs) */
function wireAskApps(root: HTMLElement) {
  const box = root.querySelector<HTMLElement>('[data-askapps]'); if (!box) return;
  type A = { id: string; name: string; access: 'look' | 'act' };
  const show = (list: A[]) => {
    box.innerHTML = list.length ? list.map(a => `<div class="pack"><p class="lbl">${esc(a.name)} · ${esc(a.access === 'act' ? t('Act') : t('Look'))}</p><button class="secondary press" data-askappflip="${esc(a.id)}" data-to="${a.access === 'act' ? 'look' : 'act'}">${esc(a.access === 'act' ? t('Look only') : t('Let it act'))}</button><button class="secondary press" data-askapprm="${esc(a.id)}">${esc(t('Remove'))}</button></div>`).join('') : `<p class="hint">${esc(t('None yet.'))}</p>`;
    box.querySelectorAll<HTMLElement>('[data-askappflip]').forEach(b => b.addEventListener('click', () => { void invoke<A[]>('apps_set', { id: b.dataset.askappflip, access: b.dataset.to }).then(show, e => toast(String(e), 'bad')); }));
    box.querySelectorAll<HTMLElement>('[data-askapprm]').forEach(b => b.addEventListener('click', () => { void invoke<A[]>('apps_set', { id: b.dataset.askapprm, access: 'remove' }).then(show, e => toast(String(e), 'bad')); }));
  };
  const invoke = async <T,>(cmd: string, args?: Record<string, unknown>) => (await import('@tauri-apps/api/core')).invoke<T>(cmd, args);
  void invoke<A[]>('apps_list').then(show, () => undefined);
  root.querySelector('[data-askappadd]')?.addEventListener('click', () => {
    const v = (k: string) => root.querySelector<HTMLInputElement>(`[data-${k}]`)?.value ?? '';
    void invoke<A[]>('apps_add', { name: v('askappname'), args: v('askappargs'), access: v('askappaccess') }).then(show, e => toast(String(e), 'bad'));
  });
}

export function wireIntelligence(root: HTMLElement, redraw: () => void) {
  wireAskApps(root);
  /* the AI switch: one tap, and Ask, its learning, the Writing Assistant and the AI apps follow at once */
  const sws = [...root.querySelectorAll<HTMLElement>('[data-aiswitch]')];
  sws.forEach((b, i) => {
    b.addEventListener('click', () => { void setAiSwitch(b.dataset.aiswitch as AiSwitch).then(() => { redraw(); refresh('chrome'); }); });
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
  root.querySelectorAll<HTMLElement>('[data-aimode]').forEach(b => b.addEventListener('click', () => { set('aiMode', b.dataset.aimode!); redraw(); refresh('chrome'); document.getElementById('set-intelligence')?.scrollIntoView({ block: 'start' }); }));
  root.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-aiset]').forEach(el => el.addEventListener('change', () => {
    const k = el.dataset.aiset as keyof Prefs, v = el.value.trim();
    /* an address checked before it is kept */
    if (k === 'aiLocalUrl' || k === 'aiCustomUrl') { const bad = addressProblem(k === 'aiLocalUrl' ? 'local' : 'custom', v); if (bad && v) { status(bad, true); return; } status(''); }
    set(k, v);
    /* another provider: its own models, so the model chosen for the last one goes */
    if (k === 'aiProvider') set('aiModel', '');
    if (el.tagName === 'SELECT') { redraw(); document.getElementById('set-intelligence')?.scrollIntoView({ block: 'start' }); }
  }));
  const keyState = async () => { const el = root.querySelector<HTMLElement>('[data-keystate]'); if (!el) return; const tg = target(); const has = tg ? await hasKey(tg.provider) : false; el.textContent = has ? t('A key is saved in the system keychain.') : t('No key saved yet.'); const drop = root.querySelector<HTMLElement>('[data-dropkey]'); if (drop) drop.hidden = !has; };
  void keyState();
  root.querySelector('[data-savekey]')?.addEventListener('click', async () => {
    const tg = target(), input = root.querySelector<HTMLInputElement>('[data-aikey]')!;
    if (!tg) return;
    if (!input.value.trim()) { toast(t('Paste the key first.'), 'bad'); input.focus(); return; }
    try { await saveKey(tg.provider, input.value); input.value = ''; toast(t('Key saved in the system keychain.')); void keyState(); }
    catch (e) { toast(String(e), 'bad'); }
  });
  root.querySelector('[data-dropkey]')?.addEventListener('click', async () => {
    const tg = target(); if (!tg) return;
    try { await saveKey(tg.provider, ''); toast(t('The key was removed from the system keychain.')); void keyState(); }
    catch (e) { toast(String(e), 'bad'); }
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
    /* (even a test is shown before it goes to a provider; not sent: nothing to say) */
    try { const a = await complete('Reply with the single word OK.', 'Test', undefined, undefined, undefined, { lane: 'test' }); if (a === null) { status(''); return; } status(a ? t('It works: the model answered.') : t('The model gave no answer.'), !a); void allowed(); }
    catch (e) { status(String((e as Error).message ?? e), true); }
  });
  wireAgentic(root, redraw);
}

function wireAgentic(root: HTMLElement, redraw: () => void) {
  const bs = [...root.querySelectorAll<HTMLElement>('[data-door]')];
  bs.forEach((b, i) => {
    b.addEventListener('click', () => { void setDoor(b.dataset.door as DoorMode).then(redraw, e => toast(String(e), 'bad')); });
    b.addEventListener('keydown', e => { const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!step) return; e.preventDefault(); bs[(i + step + bs.length) % bs.length].click(); });
  });
  void (async () => {
    const was = doorMode(), s = await doorState().catch(() => null);
    if (!s) return;
    /* (the level kept on disk differs from the one drawn: drawn again) */
    if (s.mode !== was) { redraw(); return; }
    const box = root.querySelector<HTMLElement>('[data-doorfolders]'); if (!box) return;
    const show = (fs: string[]) => {
      box.innerHTML = fs.map((f, i) => `<div class="pack"><p class="lbl" dir="ltr">${esc(f)}</p><button class="secondary press" data-doorrm="${i}">${esc(t('Remove'))}</button></div>`).join('');
      box.querySelectorAll<HTMLElement>('[data-doorrm]').forEach(b => b.addEventListener('click', () => { void removeDoorFolder(fs[Number(b.dataset.doorrm)]).then(show, e => toast(String(e), 'bad')); }));
    };
    show(s.folders);
    root.querySelector('[data-dooradd]')?.addEventListener('click', () => { void addDoorFolder().then(show, e => toast(String(e), 'bad')); });
    const pre = root.querySelector<HTMLElement>('[data-mcp]');
    /* (Claude Desktop, VS Code and Cursor each want their own shape, from MindBot's mindbot/agents) */
    void import('mindbot/agents').then(({ setupSnippets }) => {
      const all = setupSnippets({ name: 'pdfbrick', command: s.exe || 'PDFBrick.exe' }), apps = root.querySelector<HTMLElement>('[data-mcpapps]'), file = root.querySelector<HTMLElement>('[data-mcpfile]');
      const show = (k: number) => { if (pre) pre.textContent = all[k].json; if (file) file.textContent = all[k].file; apps?.querySelectorAll('button').forEach((b, j) => b.setAttribute('aria-selected', String(j === k))); };
      if (apps) { apps.innerHTML = all.map((x, k) => `<button class="secondary press" role="tab" data-app="${k}">${esc(x.app)}</button>`).join(''); apps.addEventListener('click', e => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-app]'); if (b) show(Number(b.dataset.app)); }); }
      show(0);
    });
    root.querySelector('[data-mcpcopy]')?.addEventListener('click', () => { void navigator.clipboard.writeText(pre?.textContent ?? '').then(() => toast(t('Copied.')), () => toast(t('The clipboard is not available here.'), 'bad')); });
    const last = root.querySelector<HTMLElement>('[data-doorlast]');
    const said = () => { if (last) last.textContent = lastAsked.length ? t('Last used by an agent: {what}', { what: lastAsked.slice(0, 3).map(x => `${x.tool} ${new Date(x.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`).join(' · ') }) : ''; };
    said(); addEventListener('pdfbrick:door', said);
    wireRemote(root);
  })();
}
/* Remote agents (AppDoor, ai/appdoor.ts): the switch, personal data, and the controllers, changed only here */
function wireRemote(root: HTMLElement) {
  const on = root.querySelector<HTMLInputElement>('[data-remote]'), personal = root.querySelector<HTMLInputElement>('[data-remotepersonal]'), list = root.querySelector<HTMLElement>('[data-remotelist]');
  if (!on || !personal || !list) return;
  const A = import('./appdoor');
  const show = (s: Record<string, unknown>) => {
    const r = (s.remote ?? {}) as { on?: boolean; personal?: boolean; controllers?: { name: string }[] };
    on.checked = !!r.on; personal.checked = !!r.personal; personal.disabled = !r.on;
    list.innerHTML = (r.controllers ?? []).map((c, i) => `<div class="pack"><p class="lbl">${esc(c.name)}</p><button class="secondary press" data-remoterm="${i}">${esc(t('Remove'))}</button></div>`).join('');
    list.querySelectorAll<HTMLElement>('[data-remoterm]').forEach(b => b.addEventListener('click', () => { const c = (r.controllers ?? [])[Number(b.dataset.remoterm)]; if (c) void A.then(m => m.setRemote({ remove: c.name })).then(show, e => toast(String(e), 'bad')); }));
  };
  void A.then(m => m.appDoorSettings()).then(show, () => { on.disabled = personal.disabled = true; });
  on.addEventListener('change', () => { void A.then(m => m.setRemote({ on: on.checked })).then(show, e => toast(String(e), 'bad')); });
  personal.addEventListener('change', () => { void A.then(m => m.setRemote({ personal: personal.checked })).then(show, e => toast(String(e), 'bad')); });
  root.querySelector('[data-remoteadd]')?.addEventListener('click', () => {
    const name = root.querySelector<HTMLInputElement>('[data-remotename]')?.value.trim() ?? '', key = root.querySelector<HTMLInputElement>('[data-remotekey]')?.value.trim() ?? '';
    if (!name || !key) { toast(t('A controller needs a name and a key.'), 'bad'); return; }
    void A.then(m => m.setRemote({ add: { name, key } })).then(show, e => toast(String(e), 'bad'));
  });
}
