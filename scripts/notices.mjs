// Rewrites sbom.cdx.json (npm sbom, production packages) and the package table in THIRD-PARTY-NOTICES.md from it, so
// the notices list exactly what ships, at the shipped versions. Run `npm run notices` after changing dependencies.
import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

// packages whose package.json names no licence: the licence their own LICENSE file grants
const KNOWN = { jstat: 'MIT' };

const sbom = execSync('npm sbom --sbom-format cyclonedx --omit dev', { encoding: 'utf8', maxBuffer: 1 << 26, shell: true });
const list = JSON.parse(sbom);
const rows = list.components.map(c => {
  const name = (c.group ? `${c.group}/` : '') + c.name;
  const lic = (c.licenses ?? []).map(l => l.expression ?? l.license?.id ?? l.license?.name).filter(Boolean).join(' OR ') || KNOWN[name];
  if (!lic) throw new Error(`${name} names no licence: add it to KNOWN in scripts/notices.mjs from its LICENSE file`);
  if (!c.licenses?.length) c.licenses = [{ license: { id: lic } }];
  return `| ${name} | ${c.version} | ${lic} |`;
}).sort((a, b) => a.localeCompare(b, 'en'));
/* written only now: a package without a licence stops before either file changes */
writeFileSync('sbom.cdx.json', JSON.stringify(list, null, 2) + '\n');
const md = readFileSync('THIRD-PARTY-NOTICES.md', 'utf8').replace(/\r\n/g, '\n');
const start = md.indexOf('| --- | --- | --- |\n') + '| --- | --- | --- |\n'.length, end = md.indexOf('\n## ', start);
writeFileSync('THIRD-PARTY-NOTICES.md', md.slice(0, start) + rows.join('\n') + '\n' + md.slice(end));
console.log(`${rows.length} packages listed`);
