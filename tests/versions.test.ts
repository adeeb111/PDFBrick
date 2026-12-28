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
  const all = JSON.parse(text('sbom.cdx.json')).components as { group?: string; name: string; version: string; purl?: string; licenses?: unknown[] }[];
  const list = all.filter(x => x.purl?.startsWith('pkg:npm/')).map(x => ({ id: `${x.group ? `${x.group}/` : ''}${x.name}@${x.version}`, name: `${x.group ? `${x.group}/` : ''}${x.name}`, version: x.version, licensed: !!x.licenses?.length }));
  expect(list.filter(x => !ships.has(x.id)).map(x => x.id), 'listed, but not shipped').toEqual([]);
  expect(list.filter(x => !x.licensed).map(x => x.id), 'no licence').toEqual([]);
  /* the crates the desktop app asks for are listed at their locked versions, and every one's licence text is in the file that goes into the packages */
  const locked = new Set([...text('src-tauri/Cargo.lock').matchAll(/^name = "([^"]+)"\nversion = "([^"]+)"/gm)].map(m => `${m[1]}@${m[2]}`)), crates = all.filter(x => x.purl?.startsWith('pkg:cargo/'));
  expect(crates.filter(x => !locked.has(`${x.name}@${x.version}`)).map(x => x.name), 'crates listed, but not in the lock').toEqual([]);
  const cargo = text('src-tauri/Cargo.toml'), asked = [...cargo.matchAll(/^\[(?:target\.[^\]]+\.)?dependencies\]\n([\s\S]*?)(?=^\[|(?![\s\S]))/gm)].flatMap(m => [...m[1].matchAll(/^([\w-]+)\s*=/gm)].map(x => x[1]));
  expect(asked.length).toBeGreaterThan(8); expect(asked.filter(n => !crates.some(c => c.name === n)), 'crates used, but not listed').toEqual([]);
  const texts = text('THIRD-PARTY-LICENSES.txt'); expect(all.filter(x => x.name !== 'mindbot' && !texts.includes(`\n${x.group ? `${x.group}/` : ''}${x.name} ${x.version} (`)).map(x => x.name), 'no licence text').toEqual([]);
  expect(texts).toMatch(/FrameNet Release 1\.7[\s\S]*WordNet 3\.0 Copyright 2006 by Princeton/); expect(texts).toContain('MindBot, the engine of Ask (MIT)');
  const names = new Set(list.map(x => x.name)), own = Object.keys(JSON.parse(text('package.json')).dependencies);
  expect(own.filter(n => !names.has(n)), 'shipped, but not listed').toEqual([]);
  /* every other package of the lock is listed too, but for these, which npm sbom leaves out: each with why */
  const absent: Record<string, string> = {
    postcss: 'CSS tool of the Vue SFC compiler (@vue/compiler-sfc), not in the app bundle',
    nanoid: 'used by postcss only',
    picocolors: 'used by postcss only',
    'source-map-js': 'source maps for the Vue compilers and postcss, not in the app bundle',
    '@jridgewell/resolve-uri': 'source-map tool of the compilers (magic-string), not in the app bundle',
    '@jridgewell/sourcemap-codec': 'source-map tool of the compilers (magic-string), not in the app bundle',
    '@jridgewell/trace-mapping': 'source-map tool of the compilers (magic-string), not in the app bundle',
    '@types/estree': 'type declarations only',
    entities: 'version 7, used by the Vue template compiler (@vue/compiler-core), not in the app bundle',
    typescript: 'an optional peer of vue: the compiler of the build',
  };
  const ids = new Set(list.map(x => x.id)), pkg = (id: string) => id.slice(0, id.lastIndexOf('@'));
  expect([...ships].filter(id => !ids.has(id) && !absent[pkg(id)]), 'in the lock, but not listed').toEqual([]);
  expect(Object.keys(absent).filter(n => ![...ships].some(id => pkg(id) === n)), 'left out, but no longer in the lock').toEqual([]);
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
