// R1-DOC-001: TESTING.md told testers to download files an old workflow made (a versioned setup name, a portable ZIP,
// the dev-0.6.0 branch). This holds the guide to what .github/workflows/windows.yml really produces.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const guide = readFileSync('TESTING.md', 'utf8');
const flow = readFileSync('.github/workflows/windows.yml', 'utf8');

describe('TESTING.md matches the Windows build', () => {
  it('names the artifact and files the workflow uploads', () => {
    const artifact = /name: (pdfbrick-windows)\s+path: release-files/.exec(flow)?.[1];
    expect(artifact).toBe('pdfbrick-windows');
    expect(guide).toContain('`pdfbrick-windows`');
    for (const file of ['PDFBrick-Setup.exe', 'PDFBrick-Setup.exe.sha256']) {
      expect(flow).toContain(`release-files/${file}`);
      expect(guide).toContain(`\`${file}\``);
    }
  });

  it('names the branches the workflow builds', () => {
    expect(flow).toMatch(/branches: \[main, "dev-\*"\]/);
    expect(guide).toContain('`dev-<version>`');
  });

  it('mentions nothing the workflow no longer makes', () => {
    expect(guide).not.toMatch(/_x64-setup\.exe|portable-win|pdfbrick\.exe`|dev-0\.6\.0/);
    expect(flow).not.toMatch(/portable/i);
  });
});
