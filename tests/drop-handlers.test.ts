// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import { dropHandlers, sanitizeHtml } from '../src/text/sanitize';

describe('on…= attributes are taken out before imported markup is parsed', () => {
  it('drops quoted, unquoted and bare handlers, keeps the rest of the tag', () => {
    expect(dropHandlers('<img src=x onerror=alert(4)>')).toBe('<img src=x>');
    expect(dropHandlers('<p class="a" onclick="go(\'>\')" style="color:red">x</p>')).toBe('<p class="a" style="color:red">x</p>');
    expect(dropHandlers("<svg onload='a()'/>")).toBe('<svg/>');
    expect(dropHandlers('<input ONFOCUS autofocus>')).toBe('<input autofocus>');
  });
  it('leaves text and look-alike attributes alone', () => {
    expect(dropHandlers('<p data-one="1">once onerror=x here</p>')).toBe('<p data-one="1">once onerror=x here</p>');
    expect(dropHandlers('<p title="say onerror=x">a</p>')).toBe('<p title="say onerror=x">a</p>');
  });
  it('sanitizeHtml output carries no handler', () => {
    expect(sanitizeHtml('<p onmouseover="x()">hi</p><img src="data:image/png;base64,AA" onerror=y>')).not.toMatch(/on\w+=/i);
  });
});
