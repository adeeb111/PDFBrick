// @vitest-environment happy-dom
import { it, expect, afterAll } from 'vitest';
import { useTable, t, plain } from '../src/i18n/i18n';
import ar from '../src/i18n/ar.json';

afterAll(() => useTable('en', {}));
const ISO = /[\u2066-\u2069]/;

it('values filled into Arabic text keep their direction marks on screen only, not in data made from it', async () => {
  useTable('ar', ar as unknown as Parameters<typeof useTable>[1]);
  const shown = t('{name} (changed in this window)', { name: 'Budget 2026' });
  expect(shown).toMatch(ISO);
  expect(plain(shown)).not.toMatch(ISO);
  expect(plain(shown)).toContain('Budget 2026');
  /* an attachment's name, which is also the name it is saved under */
  const { readMessage } = await import('../src/formats/mail');
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const eml = ['From: a@example.com', 'To: b@example.com', 'Subject: Chart', 'MIME-Version: 1.0', 'Content-Type: multipart/related; boundary="b1"', '',
    '--b1', 'Content-Type: text/html; charset=utf-8', '', '<p>See <img src="cid:chart1" alt="chart"></p>', '--b1',
    'Content-Type: image/png; name="chart.png"', 'Content-Transfer-Encoding: base64', 'Content-ID: <chart1>', 'Content-Disposition: inline; filename="chart.png"', '', png, '--b1--', ''].join('\r\n');
  const m = await readMessage(eml);
  expect(m.attachments[0].name).toContain('chart.png');
  expect(m.attachments[0].name).not.toMatch(ISO);
});
