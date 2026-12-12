// What the app reads at startup: the modules main.ts brings in with plain imports (not import()). Edit, Draw, Inspect
// and Settings load later (app/shell.ts SCREENS), so the start screen shows sooner.
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { resolve, dirname, relative } from 'node:path';

const ROOT = resolve(__dirname, '..');
const IMPORT = /^\s*(?:import|export)\s+(?!type\b)(?:[^'";]*?\sfrom\s*)?['"](\.[^'"]+)['"]/gm;

function startupModules(entry: string): Set<string> {
  const seen = new Set<string>(), todo = [resolve(ROOT, entry)];
  while (todo.length) {
    const f = todo.pop()!;
    if (seen.has(f)) continue;
    seen.add(f);
    if (!f.endsWith('.ts')) continue;
    for (const m of readFileSync(f, 'utf8').matchAll(IMPORT)) {
      const b = resolve(dirname(f), m[1]);
      const hit = [b, `${b}.ts`, `${b}/index.ts`].find(c => existsSync(c) && statSync(c).isFile());
      if (hit) todo.push(hit);
    }
  }
  return new Set([...seen].map(f => relative(ROOT, f).replace(/\\/g, '/')));
}

describe('startup', () => {
  const mods = startupModules('src/main.ts');
  it('does not read the Edit, Draw, Inspect or Settings screens', () => {
    for (const m of ['src/workspaces/edit.ts', 'src/workspaces/draw.ts', 'src/workspaces/inspect.ts', 'src/workspaces/settings.ts', 'src/workspaces/present.ts']) expect(mods.has(m), m).toBe(false);
  });
  it('does not read the Word-like layout (the phone screens only ask whether a page is written text)', () => {
    for (const m of ['src/office/flow.ts', 'src/text/word.ts']) expect(mods.has(m), m).toBe(false);
  });
  it('does not read the drawing features (search loads them only for a file with unsaved drawings)', () => {
    expect(mods.has('src/draw/features.ts')).toBe(false);
  });
  it('still reads the shell, the start screen and the AI switch (its mark hides Ask before anything shows)', () => {
    for (const m of ['src/app/shell.ts', 'src/app/start.ts', 'src/ai/switch.ts']) expect(mods.has(m), m).toBe(true);
  });
  it('the shell still knows how to load each of them', () => {
    const shell = readFileSync(resolve(ROOT, 'src/app/shell.ts'), 'utf8');
    for (const w of ['edit', 'draw', 'inspect', 'settings']) expect(shell).toContain(`import('../workspaces/${w}')`);
  });
});
