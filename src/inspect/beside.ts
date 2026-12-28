// Two PDFs whose pages look the same: whether what is written beside them, their comments, differs. Read by the kit, off
// the window's thread.
import type { Kit } from '../../kit/src/client';

/** The pages whose comments, or what is ticked in their form, are not the same in both. `twins`: pages of the one with their page of the other, from 0. */
export async function commentsDiffer(kit: Pick<Kit, 'pdfReader'>, a: Uint8Array, b: Uint8Array, twins: { a: number; b: number }[]): Promise<number[]> {
  const of = async (bytes: Uint8Array) => { const r = await kit.pdfReader().read(bytes); return new Map(r.pages.map(p => [p.page - 1, [...(p.form ?? []), '', ...(p.comments ?? [])].join('\n')])); };
  const x = await of(a), y = await of(b);
  return twins.filter(p => (x.get(p.a) ?? '') !== (y.get(p.b) ?? '')).map(p => p.a + 1);
}
