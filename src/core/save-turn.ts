// Which save is the newer. Every write of a file carries a turn: this page's session and a number taken as the content is
// taken (not when it is ready, or lands). The app writes a file only while no newer turn has: files.rs not_older. And saves
// of one piece of work into its own file take turns here, so the next begins with what the last one left.

const SESSION = Math.random().toString(36).slice(2, 12) || 'p';
let n = 0;
/** The turn of a save whose content is taken now. */
export const nextTurn = (): string => `${SESSION}.${++n}`;

/** Tells the app this page has started, before it saves anything: how old its saves are is counted from here, not from when
 *  the first of them arrives (files.rs saves_from). */
export async function saysItStarted(): Promise<void> {
  if (typeof window === 'undefined' || !('__TAURI_INTERNALS__' in window)) return;
  await (await import('@tauri-apps/api/core')).invoke('saves_from', { session: SESSION }).catch(() => undefined);
}

/** Said by the app when a newer save of the file is already in its place (files.rs OLDER). */
export const olderSave = (e: unknown) => /^A newer save of this file is already in its place/.test(String((e as Error)?.message ?? e));

/** Saves of one piece of work, one at a time. One asked for while another is written waits, and begins (takes its content)
 *  only then; asked for again while it waits, it is the same save: the last state is what is written. */
export class SaveLine {
  private now: Promise<unknown> | null = null;
  private next: Promise<unknown> | null = null;
  run<T>(save: () => Promise<T>): Promise<T> {
    if (this.next) return this.next as Promise<T>;
    if (!this.now) return this.begin(save);
    const next = this.free().then(() => { this.next = null; return this.begin(save); });
    this.next = next;
    return next;
  }
  /** A save of its own (Save as, into the place just picked): waits its turn too, and is never taken for one that waits. */
  async alone<T>(save: () => Promise<T>): Promise<T> {
    while (this.now || this.next) await (this.next ?? this.now)!.catch(() => undefined);
    return this.begin(save);
  }
  private async free() { while (this.now) await this.now.catch(() => undefined); }
  private begin<T>(save: () => Promise<T>): Promise<T> {
    const p = save(), end = () => { if (this.now === p) this.now = null; };
    this.now = p; p.then(end, end);
    return p;
  }
}
