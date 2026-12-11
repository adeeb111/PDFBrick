import { expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';

const text = (f: string) => readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
/* the installer, the app and the package name one version: a release with two would show the wrong one somewhere */
it('every file that names the version names the same one', () => {
  const v = JSON.parse(text('package.json')).version as string, lock = JSON.parse(text('package-lock.json'));
  expect({
    'package-lock.json': lock.version, 'package-lock.json, its root package': lock.packages[''].version,
    'src-tauri/tauri.conf.json': JSON.parse(text('src-tauri/tauri.conf.json')).version,
    'src-tauri/Cargo.toml': /^\[package\][^[]*?^version = "([^"]+)"/m.exec(text('src-tauri/Cargo.toml'))?.[1],
    'src-tauri/Cargo.lock': new RegExp(`name = "${/^name = "([^"]+)"/m.exec(text('src-tauri/Cargo.toml'))![1]}"\nversion = "([^"]+)"`).exec(text('src-tauri/Cargo.lock'))?.[1],
    'sbom.cdx.json (npm run notices)': JSON.parse(text('sbom.cdx.json')).metadata.component.version,
  }).toEqual({ 'package-lock.json': v, 'package-lock.json, its root package': v, 'src-tauri/tauri.conf.json': v, 'src-tauri/Cargo.toml': v, 'src-tauri/Cargo.lock': v, 'sbom.cdx.json (npm run notices)': v });
});

it('the list of what ships (sbom.cdx.json, THIRD-PARTY-NOTICES.md) is the packages of package-lock.json, each with a licence: npm run notices', () => {
  const lock = JSON.parse(text('package-lock.json')).packages as Record<string, { version: string; dev?: boolean }>;
  const ships = new Set(Object.entries(lock).filter(([k, v]) => k && !v.dev).map(([k, v]) => `${k.replace(/^.*node_modules\//, '')}@${v.version}`));
  const list = (JSON.parse(text('sbom.cdx.json')).components as { group?: string; name: string; version: string; licenses?: unknown[] }[]).map(x => ({ id: `${x.group ? `${x.group}/` : ''}${x.name}@${x.version}`, name: `${x.group ? `${x.group}/` : ''}${x.name}`, version: x.version, licensed: !!x.licenses?.length }));
  expect(list.filter(x => !ships.has(x.id)).map(x => x.id), 'listed, but not shipped').toEqual([]);
  expect(list.filter(x => !x.licensed).map(x => x.id), 'no licence').toEqual([]);
  const names = new Set(list.map(x => x.name)), own = Object.keys(JSON.parse(text('package.json')).dependencies);
  expect(own.filter(n => !names.has(n)), 'shipped, but not listed').toEqual([]);
  const notices = text('THIRD-PARTY-NOTICES.md');
  expect(list.filter(x => !notices.includes(`| ${x.name} | ${x.version} |`)).map(x => x.id), 'not in the notices').toEqual([]);
  /* and each row says its licence: the readable record cannot go blank by hand */
  const row = (x: { name: string; version: string }) => notices.split('\n').find(l => l.startsWith(`| ${x.name} | ${x.version} |`)) ?? '';
  expect(list.filter(x => !/^\| [^|]+ \| [^|]+ \| *[^|\s][^|]* \|/.test(row(x))).map(x => x.id), 'no licence in the notices').toEqual([]);
});

it('the public facts, the website and the README agree with the version (what the website publish checks)', async () => {
  const say = vi.spyOn(console, 'log').mockImplementation(() => {});
  try {
    const { audit } = await import('../scripts/discovery-audit.mjs' as string) as { audit(a: string[]): Promise<number> };
    const code = await audit([]);
    expect([code, JSON.parse(String(say.mock.calls[0][0])).problems]).toEqual([0, []]);
  } finally { say.mockRestore(); }
  expect(text('README.md')).toContain(`Status: **${JSON.parse(text('geo/products/pdfbrick.json')).released_version} `);
});

it('every tile on the website opens a tool the app has', () => {
  const ids = new Set([...text('src/tools/registry.ts').matchAll(/\bid: '([\w-]+)'/g)].map(m => m[1]));
  const linked = [...text('site/index.html').matchAll(/href="app\/#tool=([\w-]+)"/g)].map(m => m[1]);
  expect(linked.length).toBeGreaterThan(0);
  expect(linked.filter(id => !ids.has(id))).toEqual([]);
});
