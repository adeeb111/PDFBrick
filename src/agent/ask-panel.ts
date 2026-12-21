// Ask PDFBrick: MindBot's own Ask screen (mindbot/ui) in PDFBrick's side panel, in PDFBrick's colours. One place
// controls it all: the model list (Offline first, then the models set up in Settings ▸ Intelligence), Auto, Chat, Do
// and Connect, and MindBot's Memory, Academy and Settings tabs. Answers come from MindBot in its worker with what Ask
// reads (chat-ui.ts askReply); a source opens the file at its page; a tool or a plan runs only after a yes.
// (Edit's Writing Assistant keeps its own panel: chat-ui.ts openChat with a writing action.)
import type { MindBotUI } from 'mindbot/ui';
import { esc, toast } from '../app/dom';
import { state, refresh } from '../app/state';
import { en } from './en';

let panel: HTMLElement | null = null, ui: MindBotUI | null = null;

export const askOpen = () => !!panel?.isConnected && panel.classList.contains('open');

/** Other apps Ask may use (Connect), while Ask is open. */
let apps: Promise<Awaited<ReturnType<typeof import('../ai/ask-apps').connectedApps>> | null> | null = null;
export function closeAsk() {
  if (!panel) return;
  const el = panel;
  panel = null;
  el.classList.remove('open');
  document.body.classList.remove('asking');
  document.querySelectorAll('[data-act="suggest"], [data-r="ask"]').forEach(b => b.setAttribute('aria-pressed', 'false'));
  /* (it slides away, then goes; a keyboard close goes at once) */
  void import('./chat-ui').then(m => m.followWhere(null));
  /* (the other apps Ask started end with it) */
  void apps?.then(a => a?.close()).catch(() => undefined); apps = null;
  setTimeout(() => { ui?.destroy(); ui = null; el.remove(); }, el.classList.contains('instant') ? 0 : 220);
}

const toIntelligence = () => { state.workspace = 'settings'; refresh('chrome', 'workspace'); setTimeout(() => document.getElementById('set-intelligence')?.scrollIntoView({ block: 'start' }), 300); };

export async function openAsk(o: { keyboard?: boolean } = {}) {
  if (askOpen()) { panel!.querySelector<HTMLElement>('textarea, input')?.focus(); return; }
  panel?.remove();
  const el = document.createElement('aside');
  panel = el;
  el.className = 'askpanel mbask';
  el.setAttribute('aria-label', en('Ask PDFBrick'));
  el.innerHTML = `<button class="iconbtn press mbclose" data-close aria-label="${esc(en('Close'))}" title="${esc(en('Close'))} (Esc)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button><div class="mbhost"></div>`;
  document.body.append(el);
  el.classList.toggle('instant', !!o.keyboard);
  requestAnimationFrame(() => el.classList.add('open'));
  document.body.classList.add('asking');
  document.querySelectorAll('[data-act="suggest"], [data-r="ask"]').forEach(b => b.setAttribute('aria-pressed', 'true'));
  el.querySelector('[data-close]')!.addEventListener('click', closeAsk);
  el.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); closeAsk(); } });

  const [{ mountMindBotUI }, C, { askReply, openAt, whereNow, followWhere }, { pdfbrickModels }, S] = await Promise.all([import('mindbot/ui'), import('../mindbot/client'), import('./chat-ui'), import('../ai/models'), import('mindbot/speech')]);
  if (panel !== el) return;
  /* (the worker starts now and loads what answering needs, while the person types) */
  void Promise.resolve().then(() => C.warm()).catch(() => undefined);
  const respond = (text: string, r: { prev?: string; lastKind?: import('mindbot').Reply['kind']; why: string[]; doing?: boolean }) => askReply(text, r as never) as unknown as Promise<import('mindbot').Reply>;
  /* Memory and Academy read MindBot in its worker; "remember…" typed there is asked like any message */
  const bot = Object.assign(C.workerBot(), { respond: (text: string) => respond(text, { why: [] }) });
  ui = mountMindBotUI({
    target: el.querySelector<HTMLElement>('.mbhost')!,
    bot,
    title: en('Ask PDFBrick'),
    /* (PDFBrick's own mark in the header, not MindBot's face) */
    logo: '/favicon.svg',
    subtitle: en('Offline · on this PC'),
    storageKey: 'pdfbrick.ask.thread',
    settingsKey: 'pdfbrick.ask.settings',
    priorityKey: 'pdfbrick.ask.priorities',
    autoStudyOnIdle: false,
    respond,
    models: pdfbrickModels(),
    /* @Do: one of PDFBrick's own actions as the first chip, and the tools closest to an order nothing did */
    doExample: en('extract pages 2-5'),
    closestTools: async (text: string) => (await import('./chat-ui')).toolsNear(text).map(x => ({ call: `tool:${x.id}`, label: x.label, note: x.about || undefined, opens: true })),
    /* voice, on this PC: MindBot's recognizer in a worker beside the page (public/speech.worker.js, copied with the
       vendored build); the English pack (40 MB) is fetched once when Mic is first pressed, checked by its SHA-256 and
       kept; the sound goes nowhere else */
    speechRecognizer: (() => {
      const pack = new S.VoicePack(S.ENGLISH), ears = S.offlineRecognizer({ worker: new URL('/speech.worker.js', location.href), pack });
      /* (the recognizer reads only a pack already kept: the first Mic press gets it) */
      return { ...ears, name: ears.name, start: async (o: Parameters<typeof ears.start>[0]) => { if (!await pack.have()) await pack.get({ signal: o.signal }); return ears.start(o); } };
    })(),
    addModel: toIntelligence,
    openSource: s => void openAt(s.path, s.page, s.quote),
    /* Connect: the apps added in Settings ▸ Agentic AI ▸ Apps Ask can use */
    hostCapabilities: { externalAgents: true },
    connect: async (text: string) => {
      const a = await (apps ??= import('../ai/ask-apps').then(m => m.connectedApps()).catch(() => null));
      if (!a?.has()) return { kind: 'say', text: en('No apps yet. Add one in Settings ▸ Agentic AI ▸ Apps Ask can use.') } as never;
      return a.turn(text) as never;
    },
    /* (the Terminal: Do and Auto plan with its commands, and a change runs on the person's press and yes) */
    shell: { run: async (command: string, o: { signal: AbortSignal }) => (await import('../mindbot/ask-shell')).askRun(command, o), catalog: async () => (await import('../mindbot/ask-shell')).askCatalog() as never, needsOf: async (command: string) => { const S = await import('../mindbot/ask-shell'); return S.needsOfLine(command, await S.askCatalog()); } },
    onOffer: async offer => {
      if (offer.call.startsWith('team:')) { const a = await apps; if (!a) return { ok: false, summary: en('That app is not connected.') }; const r = await a.yes(offer.call); return { ok: r.ok, summary: r.summary }; }
      if (offer.call.startsWith('tool:')) { await (await import('../app/actions')).runTool(offer.call.slice(5)); return { ok: true, summary: en('Opened {tool}.', { tool: offer.label }) }; }
      return { ok: false, summary: en('PDFBrick has nothing that does that.') };
    },
    onApprovePlan: async plan => {
      const p = plan as unknown as { name: string; steps: unknown[]; asked?: string; attached?: boolean; files: { name: string; path: string }[] };
      let files: { name: string; bytes: Uint8Array }[] = [];
      try { const { readIndexed } = await import('../search/folders'); files = await Promise.all(p.files.map(async f => ({ name: f.name, bytes: await readIndexed(f.path, { asked: true }) }))); }
      catch (err) { toast((err as Error).message, 'bad'); return { ok: false, summary: (err as Error).message }; }
      const { openStudioWith } = await import('../workflow/studio');
      openStudioWith({ name: p.name, steps: structuredClone(p.steps) as never, asked: p.asked ?? p.name, files, run: files.length > 0 });
      return { ok: true, summary: en('Opened in Workflows.') };
    },
  });
  /* under the title: the file and page in view, following a switch of file or a page turned (or what Ask reads) */
  const sub = el.querySelector<HTMLElement>('.mb-sub');
  if (sub) {
    sub.dataset.where = '';
    let timer = 0;
    const show = async () => { const w = await whereNow(); if (panel === el) sub.textContent = w || en('Offline · on this PC'); };
    followWhere(() => { clearTimeout(timer); timer = window.setTimeout(() => void show(), 250); });
    void show();
  }
  el.querySelector<HTMLElement>('textarea, input')?.focus();
}
