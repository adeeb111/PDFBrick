import type { ToolContext } from '../types';

/** Opens a password-protected PDF (you need its password) and opens an unlocked copy. */
export async function run(ctx: ToolContext) {
  const files = await ctx.pickFiles('application/pdf,.pdf', true);
  for (const f of files) {
    const v = await ctx.form(`Unlock ${f.name}`, [{ k: 'text', id: 'pw', label: 'Password', value: '', password: true }, { k: 'note', text: 'Leave empty if the file opens without a password but blocks printing or copying.' }], 'Unlock');
    if (!v) return;
    try {
      const out = await ctx.renderer.withDoc(f.bytes, async (e, doc) => {
        await e.removeEncryption(doc).toPromise();
        return new Uint8Array(await e.saveAsCopy(doc).toPromise());
      }, String(v.pw) || undefined);
      await ctx.openAsNew(f.name.replace(/(\.pdf)?$/i, '-unlocked.pdf'), out);
      ctx.toast(`${f.name}: unlocked copy opened as a new tab.`);
    } catch { ctx.toast(`${f.name}: that password did not open the file.`, 'bad'); }
  }
}
