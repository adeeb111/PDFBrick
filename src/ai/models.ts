// The models in Ask's model list (mindbot/ui): Offline first, then the ones set up in Settings ▸ Intelligence (one
// on this PC or the network, one from a provider). Choosing one in Ask is the same choice as Intelligence's (prefs
// aiMode). A question to a model goes through PDFBrick's own path (client.ts complete): its key stays in the system
// keychain, and text that leaves this PC is shown first, as it always was. MindBot keeps no key and no address.
import { Models, type ModelEntry, type Msg, type Answer } from 'mindbot/models';
import { state } from '../app/state';
import { target, notReady, complete, desktopApp } from './client';

type Mode = 'local' | 'connected';
const PROV: Record<string, ModelEntry['provider']> = { anthropic: 'anthropic', openai: 'openai', gemini: 'google', custom: 'openrouter' };

class PdfbrickModels extends Models {
  constructor() { super({ call: async () => { throw new Error('PDFBrick asks its models itself.'); } }); this.read(); }
  /** The list and the choice, from Settings ▸ Intelligence. */
  read() {
    const p = state.prefs, list: ModelEntry[] = [];
    for (const mode of ['local', 'connected'] as Mode[]) {
      const q = { ...p, aiMode: mode }, tg = desktopApp() ? target(q) : null;
      if (!tg || notReady(q)) continue;
      list.push(mode === 'local'
        ? { id: 'local', provider: 'lmstudio', model: tg.model, base: tg.address }
        : { id: 'connected', provider: PROV[tg.provider] ?? 'openrouter', model: tg.model });
    }
    this.list = list;
    this.use = { ...this.use, all: list.some(e => e.id === p.aiMode) ? p.aiMode : 'offline', when: 'needed' };
  }
  /** The choice made in Ask is Intelligence's choice. */
  override save() {
    const to = this.use.all === 'local' || this.use.all === 'connected' ? this.use.all : 'offline';
    if (state.prefs.aiMode === to) return;
    state.prefs.aiMode = to;
    void import('../ui/settings').then(S => { S.savePrefs(state.prefs); S.applyPrefs(state.prefs); });
  }
  override async ask(e: ModelEntry, system: string, msgs: Msg[]): Promise<Answer> {
    const q = { ...state.prefs, aiMode: e.id as Mode };
    const user = msgs.map(m => (m.role === 'user' ? m.text : `(Before, PDFBrick said: ${m.text})`)).join('\n\n');
    const text = await complete(system, user, q);
    if (text === null) throw new Error('Not sent.');
    return { text, in: 0, out: 0, usd: 0 };
  }
}

/** Ask's models, read again from Settings each time Ask opens. */
export function pdfbrickModels(): Models { return new PdfbrickModels(); }
