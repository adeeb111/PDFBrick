import type { ToolContext } from '../types';
import { whyNotOpened } from '../organize/_shared';
import { tryForms } from '../../secure/password';
import { t } from '../../i18n/i18n';
import { pdfRights } from '../../core/pdf-rights';
import { limited as limits } from '../../core/rights';

/** A password that opens the file but is not the one that lifts its author's limits. */
class Limited extends Error {}

/** Opens a password-protected PDF (you need its password) and opens an unlocked copy. */
export async function run(ctx: ToolContext) {
  const files = await ctx.pickFiles('application/pdf,.pdf', true);
  for (const f of files) {
    /* (locked for people's certificates: with one's own, and only when its author limits nothing) */
    if (!ctx.unattended && await (await import('../../secure/cert-unlock')).certLocked(f.bytes)) {
      const o = await (await import('../../app/cert-open')).openCertLocked(f.name, f.bytes, ctx.pickFiles, true);
      if (o && limits(o.rights)) ctx.toast(t('{name}: its author limits what may be done with it, so its lock stays on.', { name: f.name }), 'bad');
      else if (o) { await ctx.openAsNew(f.name.replace(/(\.pdf)?$/i, '-unlocked.pdf'), o.bytes); ctx.toast(t('{name}: unlocked copy opened as a new tab.', { name: f.name })); }
      continue;
    }
    /* a wrong password asks again for the same file, with the reason, instead of closing (round 2, WEBTOOLS-2) */
    let said = '', before = '';
    const r = await pdfRights(f.bytes), limited = !(r.print && r.copy && r.edit && r.annotate && r.fill && r.assemble);
    for (;;) {
      const v = await ctx.form(t('Unlock {name}', { name: f.name }), [{ k: 'text', id: 'pw', label: 'Password', value: '', password: true }, { k: 'note', text: limited ? 'Its author limits what may be done with it. Type the password that changes its permissions.' : 'Leave empty if the file opens without a password but blocks printing or copying.' }], 'Unlock', said);
      if (!v) break; /* skipping one file leaves the others in the batch */
      try {
        const open = (pw: string) => ctx.renderer.withDoc(f.bytes, async (e, doc) => {
          if (limited && !await e.isOwnerUnlocked(doc).toPromise()) throw new Limited();
          await e.removeEncryption(doc).toPromise();
          return new Uint8Array(await e.saveAsCopy(doc).toPromise());
        }, pw || undefined);
        /* as typed, then in each Unicode form (an accent typed on a Mac is two code points) */
        const out = await tryForms(String(v.pw), open);
        await ctx.openAsNew(f.name.replace(/(\.pdf)?$/i, '-unlocked.pdf'), out);
        ctx.toast(ctx.unattended ? t('{name}: made a copy without the password.', { name: f.name }) : t('{name}: unlocked copy opened as a new tab.', { name: f.name }));
        break;
      } catch (e) {
        if (e instanceof Limited) {
          said = t('{name}: its author limits what may be done with it, and only the password that changes its permissions lifts that.', { name: f.name });
          if (ctx.unattended || String(v.pw) === before) { ctx.toast(said, 'bad'); break; }
          before = String(v.pw); continue;
        }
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
