// How many tools there are, wherever it is written by hand: each "82 tools" must say the registry's number.

/** The hand-written files that may name the count: the facts, the how-to, the home page, the theory doc and every
 *  blog post (blog is the names in content/blog). */
export const countedFiles = blog => ['geo/products/pdfbrick.json', 'HOW-TO-USE.md', 'site/index.html', 'docs/THEORY-OF-EVERYTHING.md',
  ...blog.filter(f => f.endsWith('.md')).sort().map(f => `content/blog/${f}`)];

/** Problems in one file's text when it names another count than n (the made structured data is skipped). */
export function countProblems(path, text, n) {
  const problems = [];
  for (const m of text.replace(/<!-- seo:jsonld:start[\s\S]*?seo:jsonld:end -->/, '').matchAll(/\b(\d{2,3}) (?:PDF )?tools\b/g)) {
    if (Number(m[1]) !== n) problems.push(`${path}: says "${m[0]}", there are ${n}`);
  }
  return problems;
}
