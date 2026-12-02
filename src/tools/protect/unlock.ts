import type { ToolContext } from '../types';
import { whyNotOpened } from '../organize/_shared';
import { t } from '../../i18n/i18n';

/** Opens a password-protected PDF (you need its password) and opens an unlocked copy. */
export async function run(ctx: ToolContext) {
  const files = await ctx.pickFiles('application/pdf,.pdf', true);
  for (const f of files) {
    const v = await ctx.form(t('Unlock {name}', { name: f.name }), [{ k: 'text', id: 'pw', label: 'Password', value: '', password: true }, { k: 'note', text: 'Leave empty if the file opens without a password but blocks printing or copying.' }], 'Unlock');
    if (!v) continue; /* skipping one file leaves the others in the batch */
    try {
      const out = await ctx.renderer.withDoc(f.bytes, async (e, doc) => {
        await e.removeEncryption(doc).toPromise();
        return new Uint8Array(await e.saveAsCopy(doc).toPromise());
      }, String(v.pw) || undefined);
      await ctx.openAsNew(f.name.replace(/(\.pdf)?$/i, '-unlocked.pdf'), out);
      ctx.toast(t('{name}: unlocked copy opened as a new tab.', { name: f.name }));
    } catch (e) {
      // only a password problem is blamed on the password, and an empty box is told it needs one
      const why = whyNotOpened(e);
      ctx.toast(why.password ? (String(v.pw) ? t('{name}: that password did not open the file.', { name: f.name }) : t('{name} needs its password to open. Type it in the Password box.', { name: f.name })) : t('{name} could not be read as a PDF: {why}.', { name: f.name, why: why.why }), 'bad');
    }
  }
}
