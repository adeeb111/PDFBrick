// Every link inside the site goes to a page or file that exists. Used by seo.ts for the pages it makes and for the
// hand-made ones (get.html, privacy.html and the others in HAND_MADE), which it does not make but publishes all the same.

/** Problems with the links in one page. path is under site/; exists(target) says whether site/... is there;
 *  toolIds and opens are what the app answers to after /app/#tool= and /app/#open=. */
export function linkProblems(path, text, exists, toolIds, opens, site = 'https://pdfbrick.com/') {
  const problems = [];
  for (const m of text.replace(/<script\b(?![^>]*\bsrc=)[^>]*>[\s\S]*?<\/script>/gi, '').matchAll(/\s(?:href|src|poster)=(?:"([^"]*)"|'([^']*)')/g)) {
    const u = (m[1] ?? m[2]).trim();
    if (!u || u.startsWith('#') || u.startsWith('//') || /^[a-z][a-z0-9+.-]*:/i.test(u)) continue;
    const at = new URL(u, site + path.slice('site/'.length)), to = at.pathname;
    if (to === '/app/') {
      /* the browser app is built by the Pages workflow, so app/ is not in site/ here: a tool or a part it has */
      const [, kind, id] = /^#(tool|open)=(.*)$/.exec(at.hash) ?? [];
      if (kind && !(kind === 'tool' ? toolIds : opens).has(id)) problems.push(`${path}: ${u} is not in the app`);
      continue;
    }
    const target = 'site' + to + (to.endsWith('/') ? 'index.html' : '');
    if (!exists(target) && !exists(target + '.html')) problems.push(`${path}: link to ${u} goes nowhere`);
  }
  return problems;
}
