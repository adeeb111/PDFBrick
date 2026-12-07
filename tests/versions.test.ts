import { expect, it } from 'vitest';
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
