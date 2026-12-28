// What a release says of its Windows installer: the checksum of the file that is there and whether it is signed
// (scripts/installer_said.py, run by windows.yml), with a stand-in for GitHub's own program.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { expect, it } from 'vitest';

it.skipIf(process.platform === 'win32')('a file signed after the build gets its own checksum, and one that is not signed says so', () => {
  const dir = mkdtempSync(join(tmpdir(), 'said-'));
  try {
    writeFileSync(join(dir, 'gh'), `#!/bin/sh\ncase $2 in view) cat "${dir}/body" ;; upload) cat "$4" > "${dir}/sum" ;; edit) cat "$5" > "${dir}/next" && mv "${dir}/next" "${dir}/body" ;; esac\n`); chmodSync(join(dir, 'gh'), 0o755);
    writeFileSync(join(dir, 'body'), 'New: photos é\n- Signed by hand.\n\nSHA-256 of PDFBrick-Setup.exe: `old` (check)\n');
    const run = (bytes: string, status: string, by: string) => { writeFileSync(join(dir, 'x.exe'), bytes); const said = execFileSync('python3', ['scripts/installer_said.py', 'v9.9.9', join(dir, 'x.exe'), status, by], { env: { ...process.env, PATH: `${dir}${delimiter}${process.env.PATH}` }, encoding: 'utf8' }); return { said, sha: createHash('sha256').update(bytes).digest('hex'), body: readFileSync(join(dir, 'body'), 'utf8'), sum: readFileSync(join(dir, 'sum'), 'utf8') }; };
    const a = run('one', 'NotSigned', '-'); expect(a.said).toMatch(/^::warning::/); expect(a.body).toContain('Windows signature: none.'); expect(a.body).not.toContain('`old`');
    const b = run('one, signed', 'Valid', 'Open Source Developer X'); expect(b.said).not.toContain('::warning::'); expect(b.sum).toBe(`${b.sha}  PDFBrick-Setup.exe`);
    expect(b.body).toBe(`New: photos é\n- Signed by hand.\n\nSHA-256 of PDFBrick-Setup.exe: \`${b.sha}\` (check it in PowerShell with \`Get-FileHash PDFBrick-Setup.exe\`)\n\nWindows signature: Open Source Developer X\n`);
    expect(run('one', 'UnknownError', 'X').body).toContain('could not confirm it');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
