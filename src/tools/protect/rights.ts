import type { ToolContext } from '../types';
import { requireDoc, baseName } from '../organize/_shared';
import { may, refused, rightsOf, type What } from '../../core/rights';
import { ask } from '../../app/form';
import { t } from '../../i18n/i18n';

const LAST = 'pdfbrick.rights.last', DAY = 86_400_000;

const signInFirst = (server: string) => t('Sign in first: in the PDFBrick window, open the Terminal and type: rights in {server}', { server });

/** A copy of the open PDF that only chosen people can open, through a rights server. It is encrypted on this computer:
 *  the server gets its title, its key and the people's names, never the document. */
export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx), C = await import('../../rights/client');
  if (!C.canUse() && !ctx.describing) { ctx.toast(t('This works in the PDFBrick app on a computer.'), 'bad'); return; }
  let said: string | undefined, v: Awaited<ReturnType<typeof ctx.form>>, server: string | null = null, names: string[] = [], before = '';
  let kept: Record<string, string | boolean> = { server: localStorage.getItem(LAST) ?? '', title: baseName(ctx.docName()), people: '', groups: '', ends: '0', offline: '0', print: false, copy: false, annotate: false, fill: false, edit: false, ai: false, mark: true };
  for (;;) {
    v = await ctx.form('Protect for people', [
      { k: 'note', text: 'It needs a rights server of your own. The server is free: github.com/adeeb111/pdfbrick-rights' },
      { k: 'text', id: 'server', label: 'Address of your rights server', value: String(kept.server), placeholder: 'https://', required: true },
      { k: 'text', id: 'title', label: 'Title people see', value: String(kept.title), required: true },
      { k: 'area', id: 'people', label: 'Who may open it: one account name on each line', value: String(kept.people), rows: 3 },
      { k: 'area', id: 'groups', label: 'Groups that may open it: one on each line (optional)', value: String(kept.groups), rows: 2 },
      { k: 'check', id: 'print', label: 'Allow printing', value: !!kept.print },
      { k: 'check', id: 'copy', label: 'Allow copying text and pictures', value: !!kept.copy },
      { k: 'check', id: 'annotate', label: 'Allow comments', value: !!kept.annotate },
      { k: 'check', id: 'fill', label: 'Allow filling in forms', value: !!kept.fill },
      { k: 'check', id: 'edit', label: 'Allow changes', value: !!kept.edit },
      { k: 'check', id: 'ai', label: 'Allow AI assistants to read it', value: !!kept.ai },
      { k: 'check', id: 'mark', label: 'Show the reader\'s name across the pages', value: !!kept.mark },
      { k: 'select', id: 'ends', label: 'Access ends', value: String(kept.ends), chosen: !!said, options: [['0', 'Never, until you take it away'], ['1', 'After 1 day'], ['7', 'After 7 days'], ['30', 'After 30 days'], ['90', 'After 90 days']] },
      { k: 'select', id: 'offline', label: 'Reading without the server', value: String(kept.offline), chosen: !!said, options: [['0', 'Not allowed'], ['1', 'For 1 hour'], ['24', 'For 1 day'], ['168', 'For 7 days'], ['720', 'For 30 days']] },
      { k: 'note', text: 'Access taken away counts at once for people who are online, and after the time chosen here for people who are not. Nothing can stop a person who may read a page from photographing it.' },
    ], 'Protect a copy', said);
    if (!v) return;
    /* (on the command line and from an AI app: one after another with commas) */
    const lines = (x: unknown) => [...new Set(String(x).split(ctx.unattended ? /[\r\n,;]+/ : /\r?\n/).map(y => y.trim()).filter(Boolean))];
    kept = v as typeof kept; server = C.plainAddress(String(v.server)); names = lines(v.people); const groups = lines(v.groups);
    /* (nobody is given more than its own author allows) */
    const over = (['print', 'copy', 'annotate', 'fill', 'edit', 'ai'] as What[]).find(w => v![w] && !may(id, w));
    said = !server ? t('That is not the address of a rights server. It starts with https://.') : !String(v.title).trim() || String(v.title).trim().length > 200 ? t('Give the document a title of 1 to 200 letters.') : over ? refused(over, rightsOf(id)) : undefined;
    if (!said && server) {
      const { asks } = await import('../../app/rights-window');
      try {
        if (ctx.unattended) {
          if (!await C.signedIn(server)) { ctx.toast(signInFirst(server), 'bad'); return; }
          /* (nobody gets access without a person's yes: --yes, or the AI app's confirm) */
          const who = [...names, ...groups].join(', ');
          const title = String(v.title).trim();
          /* (nor does a server get the title and the key of a document) */
          if (!await ask(who ? t('Give {who} access to “{title}”?', { who, title }) : t('Keep the key of “{title}” on {server}? Only you can open the copy then.', { title, server }))) return;
        }
        /* (the person typed this address just now, so it is not asked about again) */
        else if (!await C.signIn(server, { ...asks, trust: async () => true })) return;
        const rights = [...(['print', 'copy', 'annotate', 'fill', 'ai'] as What[]).filter(w => v![w]), ...(v.edit ? (['edit', 'assemble'] as What[]).filter(w => may(id, w)) : [])], ends = Number(v.ends), offline = Number(v.offline);
        const out = await C.protectFor(ctx.controller.current(id).bytes, server, String(v.title).trim(), [...names.map(name => ({ name })), ...groups.map(group => ({ group }))].map(who => ({ ...who, rights, ...(ends ? { until: Date.now() + ends * DAY } : {}), ...(offline ? { offline } : {}) })), !!v.mark);
        try { localStorage.setItem(LAST, server); } catch { /* typed again next time */ }
        ctx.download(`${baseName(ctx.docName())}-protected.pdf`, out);
        ctx.toast(names.length + groups.length ? t('A protected copy is ready to send. The file open here is unchanged.') : t('A protected copy is ready. Only you can open it: add people on the server\'s page.'));
        if (server.startsWith('http:')) ctx.toast(t('This server\'s address works only on this computer, so nobody else can open the copy yet.'), 'warn');
        return;
      } catch (e) { said = ctx.unattended && e instanceof C.RightsError && e.code === 'sign-in' ? signInFirst(server) : e instanceof C.RightsError ? e.message : t('The rights server had a problem. Try again later.'); }
    }
    const now = JSON.stringify(v);
    if (ctx.unattended || now === before) { ctx.toast(`${said} ${t('Nothing was saved.')}`, 'bad'); return; }
    before = now;
  }
}
