import type { ToolContext } from '../types';
import { whyNotOpened } from '../organize/_shared';
import { tryForms } from '../../secure/password';
import { t } from '../../i18n/i18n';

/** Opens a password-protected PDF (you need its password) and opens an unlocked copy. */
export async function run(ctx: ToolContext) {
  const files = await ctx.pickFiles('application/pdf,.pdf', true);
  for (const f of files) {
    /* a wrong password asks again for the same file, with the reason, instead of closing (round 2, WEBTOOLS-2) */
    let said = '', before = '';
    for (;;) {
      const v = await ctx.form(t('Unlock {name}', { name: f.name }), [{ k: 'text', id: 'pw', label: 'Password', value: '', password: true }, { k: 'note', text: 'Leave empty if the file opens without a password but blocks printing or copying.' }], 'Unlock', said);
      if (!v) break; /* skipping one file leaves the others in the batch */
      try {
        const open = (pw: string) => ctx.renderer.withDoc(f.bytes, async (e, doc) => {
          await e.removeEncryption(doc).toPromise();
          return new Uint8Array(await e.saveAsCopy(doc).toPromise());
        }, pw || undefined);
        /* as typed, then in each Unicode form (an accent typed on a Mac is two code points) */
        const out = await tryForms(String(v.pw), open);
        await ctx.openAsNew(f.name.replace(/(\.pdf)?$/i, '-unlocked.pdf'), out);
        ctx.toast(ctx.unattended ? t('{name}: made a copy without the password.', { name: f.name }) : t('{name}: unlocked copy opened as a new tab.', { name: f.name }));
        break;
      } catch (e) {
        // only a password problem is blamed on the password, and an empty box is told it needs one
        const why = whyNotOpened(e);
        if (!why.password) { ctx.toast(t('{name} could not be read as a PDF: {why}.', { name: f.name, why: why.why }), 'bad'); break; }
        said = String(v.pw) ? t('{name}: that password did not open the file.', { name: f.name }) : t('{name} needs its password to open. Type it in the Password box.', { name: f.name });
        /* the command line, a workflow's saved answer or anything that answers the same again is told once and stops */
        if (ctx.unattended || String(v.pw) === before) { ctx.toast(said, 'bad'); break; }
        before = String(v.pw);
      }
    }
  }
}
