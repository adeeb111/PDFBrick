// @vitest-environment happy-dom
// The code editor's Enter and Tab put their text in as typing does (execCommand), so the box's own undo keeps every
// step; where the browser cannot, the text still goes in.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { openCode } from '../src/code/editor';

const key = (ta: HTMLTextAreaElement, k: string, shiftKey = false) => ta.dispatchEvent(new KeyboardEvent('keydown', { key: k, shiftKey, bubbles: true, cancelable: true }));
const box = async (text: string) => { await openCode({ name: 'a.txt', bytes: new TextEncoder().encode(text) }); return document.querySelector<HTMLTextAreaElement>('.cvtext')!; };
afterEach(() => { document.body.innerHTML = ''; delete (document as { execCommand?: unknown }).execCommand; });

describe('code editor: Enter and Tab', () => {
  it('go through the browser\'s own typing', async () => {
    const ta = await box('  one\n  two'), did: unknown[][] = [];
    (document as { execCommand?: unknown }).execCommand = vi.fn((cmd: string, _u: boolean, text?: string) => { const a = ta.selectionStart, b = ta.selectionEnd, at = a + (text ?? '').length; did.push([cmd, text, a, b]); ta.value = ta.value.slice(0, a) + (text ?? '') + ta.value.slice(b); ta.setSelectionRange(at, at); return true; });
    ta.setSelectionRange(5, 5); key(ta, 'Enter'); expect(ta.value).toBe('  one\n  \n  two');
    key(ta, 'Tab'); key(ta, 'Tab', true); expect(ta.value).toBe('  one\n  \n  two');
    ta.setSelectionRange(0, ta.value.length); key(ta, 'Tab'); expect(ta.value).toBe('    one\n    \n    two');
    expect(did.map(d => d[0])).toEqual(['insertText', 'insertText', 'delete', 'insertText']); expect(did[0]).toEqual(['insertText', '\n  ', 5, 5]);
  });
  it('still go in where the browser has no such command, and the page knows', async () => {
    const ta = await box('  one'); ta.setSelectionRange(5, 5); key(ta, 'Enter');
    expect(ta.value).toBe('  one\n  '); expect(document.querySelector('.cvname')!.textContent).toContain('●');
  });
});
