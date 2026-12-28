// What a drawing made from somebody else's file or text could not keep, told in one short sentence. Every reader (Mermaid,
// draw.io, SVG, Visio) names it from this list, so the same loss is told in the same words.
import { inWords, t } from '../i18n/say';

const WHAT = {
  turned: () => t('turned or mirrored shapes'), shade: () => t('gradients and patterns'), shadow: () => t('shadows and effects'), dash: () => t('dashed outlines of boxes'), width: () => t('line widths of boxes'),
  web: () => t('web links'), tip: () => t('tooltips'), data: () => t('object data'), bends: () => t('the bends of joined lines'), curve: () => t('curved outlines'), italic: () => t('italics'), clip: () => t('clipping'), ends: () => t('line ends that are no arrows'), path: () => t('words along a curve'),
  lines: () => t('link styles and line widths'), theme: () => t('the theme'), about: () => t('the description (accDescr)'), who: () => t('the shapes of those taking part (actor)'), born: () => t('where someone comes or goes (create, destroy)'),
  /* (these two come with names) */
  gone: () => t('colours for what is not in it: {names}'), tint: () => t('unknown colours: {names}'),
};
export type Lost = keyof typeof WHAT;
/** What was lost, each with how many times or, for the last two, for which names. */
export class Left {
  private n = new Map<Lost, number>(); private names = new Map<Lost, Set<string>>();
  add(what: Lost, name?: string) { this.n.set(what, (this.n.get(what) ?? 0) + 1); if (name !== undefined) { const l = this.names.get(what) ?? new Set<string>(); l.add(name.slice(0, 40)); this.names.set(what, l); } }
  /** "shadows and effects (3), tooltips"; nothing when all was kept. */
  get list(): string { return [...this.n].map(([k, n]) => { const l = [...this.names.get(k) ?? []]; return l.length ? WHAT[k]().replace('{names}', () => l.slice(0, 5).join(' ') + (l.length > 5 ? '…' : '')) : `${WHAT[k]()}${n > 1 ? ` (${n})` : ''}`; }).join(', '); }
  get told(): string { const what = this.list; return what ? t('Not kept: {what}.', { what }) : ''; }
}
/** The English of all of it, for a table of translations. */
export const LEFT_SAYS = inWords({ lang: 'en', table: {} }, () => ['Not kept: {what}.', ...Object.values(WHAT).map(f => f())]);
/** Whether a Mermaid text asks for a theme or colours of its own for the whole diagram (its settings, or its front matter). */
export const themed = (head: string, src: string) => /\btheme(?:Variables|CSS)?["']?\s*:\s*(?!\s|["']?default\b|$)/.test([head, ...src.match(/%%\{[\s\S]*?\}%%/g) ?? []].join('\n'));
