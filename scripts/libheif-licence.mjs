// Puts libheif's own licence (LGPL and GPL, as its package brings it) beside the unchanged libheif file, in the app and
// in the kit: its licence asks for that.
import { readFileSync } from 'node:fs';

export const libheifLicence = dir => ({
  name: 'libheif-licence',
  generateBundle() { this.emitFile({ type: 'asset', fileName: `${dir}/libheif-LICENSE.txt`, source: readFileSync(new URL('../node_modules/libheif-js/libheif-wasm/LICENSE', import.meta.url)) }); },
});
