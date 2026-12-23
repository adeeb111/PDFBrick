// @vitest-environment happy-dom
/* A first-time user's walk (2026-12-23): a new letter left for the start screen came back in the reading view, where
   typing does nothing. */
import { describe, it, expect, vi } from 'vitest';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
import { PDFDocument } from 'pdf-lib';
import { state, controller, writes } from '../src/app/state';
import { switchDoc } from '../src/app/actions';
import { startReading, readDoc, isReading } from '../src/app/reader';

const pdf = async () => { const d = await PDFDocument.create(); d.addPage(); return d.save(); };

describe('coming back to a file from another tab', () => {
  it('a letter being written is there to type in; a PDF is there to read; Read, when chosen, stays', async () => {
    const letter = await controller.open('Document.pdf', await pdf()), book = await controller.open('book.pdf', await pdf());
    writes.add(letter); startReading(book);
    Object.assign(state, { atStart: true, workspace: 'home', activeDoc: letter });
    switchDoc(letter); expect(state.workspace).toBe('edit');
    Object.assign(state, { atStart: true, workspace: 'home' });
    switchDoc(book); expect(state.workspace).toBe('home'); expect(isReading()).toBe(true);
    switchDoc(letter); expect(state.workspace).toBe('edit');
    readDoc(letter); Object.assign(state, { atStart: true, workspace: 'home' });
    switchDoc(letter); expect(isReading()).toBe(true);
  });
});
