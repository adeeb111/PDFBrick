// The AI switch: Off, Ask (PDFBrick's own offline helper, learning from your files, notes it notices, the Writing
// Assistant) or AI apps (MCP). One at a time. Off stops every kind of AI in PDFBrick; AI apps stops Ask, so only the AI
// app you connected works with PDFBrick. The desktop app keeps it in a file the MCP server reads too (aiswitch.rs).

export type AiSwitch = 'off' | 'ask' | 'mcp';
const KEY = 'pdfbrick.ai.switch';
const valid = (m: unknown): m is AiSwitch => m === 'off' || m === 'ask' || m === 'mcp';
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
function stored(): AiSwitch { try { const m = localStorage.getItem(KEY); return valid(m) ? m : 'off'; } catch { return 'off'; } }
/** Ask (and everything it does in the background) may run. */
export const askOn = () => cur === 'ask';

function mark() { if (typeof document !== 'undefined') document.documentElement.dataset.ai = cur; }
mark();

/** Reads the switch the desktop app keeps (the same one the MCP server reads), once at start. */
export async function loadAiSwitch(): Promise<AiSwitch> {
  let kept: AiSwitch = stored();
  if (desktop()) { try { const m = await (await import('@tauri-apps/api/core')).invoke<string>('ai_switch_get'); if (valid(m)) kept = m; } catch { /* the last one kept here */ } }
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

export const SWITCH_SAID: Record<AiSwitch, string> = {
  off: 'All AI is off: Ask, learning from your files, the Writing Assistant and AI apps (MCP).',
  ask: 'Ask works offline on this PC. AI apps (MCP) are off.',
  mcp: 'AI apps you connect (MCP) can use PDFBrick. Ask and its learning are off.',
};
