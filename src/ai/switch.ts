// The AI switch: Off or Ask (PDFBrick's own offline helper, learning from your files, notes it notices, the Writing
// Assistant). Off stops every kind of AI in PDFBrick, AI agents too. AI agents ask through Ask's MindBot (Settings ▸
// Agentic AI, door.ts). The desktop app keeps it in a file the agents' relay reads too (aiswitch.rs); "mcp", kept by an
// older PDFBrick, reads as Ask (door.rs carries it over).

export type AiSwitch = 'off' | 'ask';
const KEY = 'pdfbrick.ai.switch';
const valid = (m: unknown): m is AiSwitch => m === 'off' || m === 'ask';
const read = (m: unknown): unknown => (m === 'mcp' ? 'ask' : m);
/** Ask was muted until MindBot joined it. In the MindBot pilot it is back, with MindBot answering (ask-settings.ts
 *  engine). muteAsk(true) mutes it again. */
let muted = false;
export const askMuted = () => muted;
/** While Ask is muted, a switch kept on Ask reads as Off. */
const allowed = (m: AiSwitch): AiSwitch => (muted && m === 'ask' ? 'off' : m);
let cur: AiSwitch = allowed(stored());
const desktop = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

export const aiSwitch = () => cur;
/** Mutes or brings back Ask; the switch keeps its place and Ask's own choice comes back with it. */
export function muteAsk(on: boolean) { muted = on; cur = allowed(stored()); mark(); }
/* (never set: Off, as the desktop side reads it, aiswitch.rs; review S-13) */
function stored(): AiSwitch { try { const m = read(localStorage.getItem(KEY)); return valid(m) ? m : 'off'; } catch { return 'off'; } }
/** Ask (and everything it does in the background) may run. */
export const askOn = () => cur === 'ask';

function mark() { if (typeof document !== 'undefined') document.documentElement.dataset.ai = cur; }
mark();

/** Reads the switch the desktop app keeps (the same one the MCP server reads), once at start. */
export async function loadAiSwitch(): Promise<AiSwitch> {
  let kept: AiSwitch = stored();
  if (desktop()) { try { const m = read(await (await import('@tauri-apps/api/core')).invoke<string>('ai_switch_get')); if (valid(m)) kept = m; } catch { /* the last one kept here */ } }
  cur = allowed(kept);
  /* a switch kept on Ask stays on Ask underneath, so Ask comes back as it was when it is no longer muted */
  try { localStorage.setItem(KEY, kept); } catch { /* this session only */ }
  mark();
  return cur;
}

/** Moves the switch: Ask's panel closes and its background work stops at once when it is not on Ask. */
export async function setAiSwitch(m: AiSwitch): Promise<void> {
  m = allowed(m);
  cur = m;
  try { localStorage.setItem(KEY, m); } catch { /* this session only */ }
  mark();
  if (desktop()) { try { await (await import('@tauri-apps/api/core')).invoke('ai_switch_set', { mode: m }); } catch { /* kept in this window */ } }
  if (m !== 'ask') { (await import('../agent/chat-ui')).closeChat(); }
  dispatchEvent(new CustomEvent('pdfbrick:ai-switch', { detail: m }));
}
