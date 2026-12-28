// The kit's own THIRD-PARTY-NOTICES.md, made when the kit is built (kit/vite.config.ts): the app's, with only the packages
// whose code is in the kit, and only the parts about files that are.

/** `md`: the app's notices; `used`: the npm packages whose code went into the kit. */
export function kitNotices(md, used) {
  const [head, ...parts] = md.replace(/\r\n/g, '\n').split(/\n(?=## )/);
  const row = l => /^\| (@?[^ |]+) \| \S+ \| /.exec(l)?.[1], listed = new Set(head.split('\n').map(row).filter(Boolean));
  const missing = [...used].filter(p => !listed.has(p));
  if (missing.length) throw new Error(`${missing.join(', ')}: in the kit, and not in THIRD-PARTY-NOTICES.md (npm run notices)`);
  const table = head.split('\n').slice(head.split('\n').findIndex(l => l.startsWith('| Package |'))).filter(l => { const p = row(l); return !p || p === 'Package' || p === '---' || used.has(p); }).join('\n').trim();
  const part = name => { const p = parts.find(x => x.startsWith(`## ${name}\n`)); if (!p) throw new Error(`THIRD-PARTY-NOTICES.md has no part "${name}" any more, which the kit needs`); return p.trim(); };
  const files = part('Bundled files that are not npm packages').split('\n').filter(l => !l.startsWith('| ') || /^\| (?:What|---) /.test(l) || l.includes('in the kit'));
  if (!files.some(l => l.includes('in the kit'))) throw new Error('THIRD-PARTY-NOTICES.md no longer says which fonts are in the kit');
  return `# Third-party notices of the PDFBrick kit

The kit's code has these packages in it. Each keeps its own licence; the full texts are in \`THIRD-PARTY-LICENSES.txt\`, which
is the whole PDFBrick app's and so names more than is here.

${table}

${files.join('\n')}

${part('Photo decoders')}
`;
}
