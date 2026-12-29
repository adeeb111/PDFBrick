// @vitest-environment happy-dom
/* A PDF under a publisher's DRM: the protection is named, and Acrobat is offered only where it can be started. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
const io = vi.hoisted(() => ({ has: true, asked: [] as string[], fail: '' }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: async (c: string, a?: { path: string }) => {
  io.asked.push(a ? `${c} ${a.path}` : c);
  if (c === 'has_acrobat') return io.has;
  if (io.fail) throw io.fail;
  return undefined;
} }));
import { sayProtected } from '../src/app/protected';

const button = () => document.querySelector<HTMLButtonElement>('.toast-act'), said = () => [...document.querySelectorAll('.toast-text')].map(x => x.textContent).join('\n');
beforeEach(() => { document.body.innerHTML = ''; io.has = true; io.fail = ''; io.asked = []; (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {}; });

describe('a file under DRM', () => {
  it('names the protection, says the file is not damaged, and hands it to Acrobat', async () => {
    await sayProtected('guide.pdf', 'FileOpen', 'C:\\Docs\\guide.pdf');
    expect(said()).toMatch(/guide\.pdf is protected with FileOpen.*not damaged/);
    expect(button()!.textContent).toBe('Open in Acrobat'); button()!.click();
    await vi.waitFor(() => expect(io.asked).toContain('open_in_acrobat C:\\Docs\\guide.pdf'));
  });
  it('lets the person choose another program when Acrobat is not there', async () => {
    io.has = false; await sayProtected('a.pdf', undefined, 'C:\\a.pdf'); expect(said()).toMatch(/DRM/); expect(button()!.textContent).toBe('Another app…'); button()!.click();
    await vi.waitFor(() => expect(io.asked).toContain('open_with C:\\a.pdf'));
  });
  it('no button without a file on this PC, or in the browser', async () => { await sayProtected('b.pdf', 'FileOpen'); expect(button()).toBeNull();
    delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__; await sayProtected('c.pdf', 'FileOpen', 'C:\\c.pdf'); expect(button()).toBeNull();
  });
  it('says why when Acrobat could not be started', async () => {
    io.fail = 'Acrobat was not found on this PC.'; await sayProtected('d.pdf', 'FileOpen', 'C:\\d.pdf'); button()!.click();
    await vi.waitFor(() => expect(said()).toContain('Acrobat was not found on this PC.'));
  });
});
