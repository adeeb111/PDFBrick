// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import { offlineHtml } from '../src/tools/convert/office-to-pdf';

describe('web pages are made self-contained before Office converts them', () => {
  it('takes away everything that would reach out, and keeps pictures already in the page', () => {
    const page = `<html><head><link rel="stylesheet" href="http://10.0.0.5/s.css"><base href="file:///C:/"><meta http-equiv="refresh" content="0;url=http://169.254.169.254/"><style>@import url(http://x/y.css); body{background:url(file:///etc/passwd)}</style><script>alert(1)</script></head>
      <body onload="x()"><img src="http://localhost/track.png" alt="Logo"><img src="data:image/png;base64,AAAA"><a href="file://server/share">share</a><a href="https://example.com">web</a>
      <iframe src="http://127.0.0.1"></iframe><div style="background-image:url('\\\\\\\\server\\\\x.png')">text</div></body></html>`;
    const out = new TextDecoder().decode(offlineHtml(new TextEncoder().encode(page)));
    for (const bad of ['10.0.0.5', 'file:', '169.254', '<script', 'localhost', '127.0.0.1', '@import', 'onload', '\\\\server']) expect(out).not.toContain(bad);
    expect(out).toContain('data:image/png;base64,AAAA');
    expect(out).toContain('https://example.com');
    expect(out).toContain('Logo');
    expect(out).toContain('text');
  });
  it('a picture list with a web address after an inside picture is dropped', () => {
    const out = new TextDecoder().decode(offlineHtml(new TextEncoder().encode('<img src="data:image/png;base64,AAAA" srcset="data:image/png;base64,AAAA 1x, https://x.example/big.png 2x"><img srcset="data:image/png;base64,BBBB 1x, data:image/png;base64,CCCC 2x">')));
    expect(out).not.toContain('x.example');
    expect(out).toContain('CCCC');
  });
});
