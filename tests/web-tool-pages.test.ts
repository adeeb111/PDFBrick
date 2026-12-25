// @vitest-environment happy-dom
// The website's tool pages: What's new does not cover them, and is not shown on a first visit.
import { describe, it, expect, beforeEach } from 'vitest';
import { maybeShowNews, NEWS } from '../src/onboard/whatsnew';

const shown = () => !!document.querySelector('.news-wrap');

describe("What's new", () => {
  beforeEach(() => { document.body.innerHTML = ''; document.body.className = ''; localStorage.clear(); localStorage.setItem('pdfbrick.welcomed', '1'); });
  it('is not shown on a first visit, even one a tool link marked as welcomed', () => {
    maybeShowNews();
    expect(shown()).toBe(false);
  });
  it('is not shown over a tool page', () => {
    localStorage.setItem('pdfbrick.seenVersion', '0.0.1'); document.body.classList.add('solo');
    maybeShowNews();
    expect(shown()).toBe(false);
  });
  it('is still shown after an update', () => {
    if (!NEWS[__APP_VERSION__]) return;
    localStorage.setItem('pdfbrick.seenVersion', '0.0.1');
    maybeShowNews();
    expect(shown()).toBe(true);
  });
});
