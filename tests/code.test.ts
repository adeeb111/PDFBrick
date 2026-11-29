// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import { codeHtml, formatCode } from '../src/text/code';

describe('code blocks', () => {
  it('recognises JSON and colours it inline', async () => {
    const r = await codeHtml('{"router":"PE1","vlan":100}');
    expect(r.lang).toBe('json');
    expect(r.html).toContain('data-code="json"');
    expect(r.html).toMatch(/<span style="color:#[0-9A-F]{6}">/);
    expect(r.html).not.toContain('class=');
  });
  it('tidies JSON and XML', async () => {
    expect(await formatCode('{"a":1,"b":[2,3]}', 'python')).toBe('{\n  "a": 1,\n  "b": [\n    2,\n    3\n  ]\n}');
    expect(await formatCode('<a><b>x</b><c/></a>', 'xml')).toBe('<a>\n  <b>\n    x\n  </b>\n  <c/>\n</a>');
  });
  it('tidies JavaScript through Prettier', async () => {
    expect(await formatCode('const x={a:1,b:2}', 'javascript')).toBe('const x = { a: 1, b: 2 };');
  });
  it('explains when a language cannot be tidied', async () => {
    await expect(formatCode('router bgp 65000', 'plaintext')).rejects.toThrow(/spacing is kept/);
  });
});
