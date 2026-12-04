import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { instrumentPage, instrumentWebsite } from './site-analytics.mjs';

const config = { enabled: true, hostname: 'pdfbrick.com', scope: 'public-website-only', token: '7755f6a533244bb2af9788538067a2f4' };
const document = `<html><head><meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self'; connect-src 'self'; object-src 'none'"></head><body>Test</body></html>`;
test('the approved beacon and both required CSP permissions are present exactly once', () => {
  const result = instrumentPage(document, config);
  assert.match(result, /data-cf-beacon='\{"token":"7755f6a533244bb2af9788538067a2f4"\}'/);
  assert.match(result, /script-src 'self' https:\/\/static.cloudflareinsights.com/);
  assert.match(result, /connect-src 'self' https:\/\/cloudflareinsights.com/);
  assert.ok(result.includes("object-src 'none'"));
  assert.equal(instrumentPage(result, config), result);
  assert.equal((result.match(/beacon.min.js/g) ?? []).length, 1);
});
test('rejects an unexpected configuration, missing CSP and duplicate beacons', () => {
  assert.throws(() => instrumentPage(document, { ...config, token: 'bad' }));
  assert.throws(() => instrumentPage('<html><body>Missing CSP</body></html>', config));
  assert.throws(() => instrumentPage(document.replace('</body>', '<script src="https://static.cloudflareinsights.com/beacon.min.js"></script></body>'), config));
  assert.equal(instrumentPage('google-site-verification: google-test.html', config), 'google-site-verification: google-test.html');
});
test('covers nested website pages, preserves verification, and never changes the editor', () => {
  const root = mkdtempSync(join(tmpdir(), 'pdfbrick-analytics-'));
  try {
    writeFileSync(join(root, 'CNAME'), 'pdfbrick.com');
    writeFileSync(join(root, 'index.html'), document);
    mkdirSync(join(root, 'tools'));
    writeFileSync(join(root, 'tools', 'merge.html'), document);
    mkdirSync(join(root, 'app'));
    writeFileSync(join(root, 'app', 'index.html'), document);
    writeFileSync(join(root, 'google-test.html'), 'google-site-verification: google-test.html');
    assert.throws(() => instrumentWebsite(root, config, true), /missing\/stale/);
    assert.equal(instrumentWebsite(root, config), 2);
    assert.equal(instrumentWebsite(root, config, true), 2);
    assert.equal(readFileSync(join(root, 'app', 'index.html'), 'utf8'), document);
    assert.equal(readFileSync(join(root, 'google-test.html'), 'utf8'), 'google-site-verification: google-test.html');
    writeFileSync(join(root, 'app', 'index.html'), instrumentPage(document, config));
    assert.throws(() => instrumentWebsite(root, config, true), /document editor/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
