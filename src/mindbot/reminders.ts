// The reminders you gave Ask, said at their time while PDFBrick is open: a line at the foot of the window, and a message
// in Ask that stays. MindBot knows which are due and says each once. Nothing starts when no reminder was ever set.
import { askOn } from '../ai/switch';
import { toldNow } from '../agent/told';

let looking = false;
/** Says what is due now. */
export async function remindNow(): Promise<void> {
  if (looking || !askOn()) return;
  const k = toldNow();
  if (k && !k.timed) return;
  looking = true;
  try {
    const due = await (await import('./client')).dueNow();
    if (!due.length) return;
    const [{ thread, keep }, { toast }] = await Promise.all([import('../agent/chat'), import('../app/dom')]);
    keep([...thread(), ...due.map(text => ({ id: crypto.randomUUID(), who: 'pb' as const, at: Date.now(), reply: { kind: 'say' as const, text } }))]);
    dispatchEvent(new Event('pdfbrick:ask-thread'));
    for (const text of due) toast(text);
  } finally { looking = false; }
}

/** Looks a few seconds after the app opened, then every minute. */
export function startReminders() {
  const look = () => void remindNow().catch(() => undefined);
  setTimeout(look, 3000);
  setInterval(look, 60_000);
}
