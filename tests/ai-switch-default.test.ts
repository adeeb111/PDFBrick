// @vitest-environment happy-dom
// Review S-13: on a fresh install the AI switch is Off on both sides. The page reads Off while Ask is muted, and the
// desktop side (aiswitch.rs, which ai_ask checks before anything is sent) falls back to "off", not "ask", when the
// switch was never set or cannot be read. The crate does not build here, so its fallback is read from the source;
// its own test (kept_in_a_file_command_line_runs_read) checks the same on the PC.
import { it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

it('the desktop switch falls back to off, never to ask', () => {
  const rs = readFileSync('src-tauri/src/aiswitch.rs', 'utf8');
  const body = rs.slice(rs.indexOf('pub fn mode()'), rs.indexOf('#[tauri::command]'));
  expect(body).toMatch(/\{ m \} else \{ "off"\.into\(\) \}/);
  expect(body).not.toMatch(/else \{ "ask"/);
});

it('a fresh profile reads Off on the page too', async () => {
  localStorage.clear();
  const S = await import('../src/ai/switch');
  expect(S.aiSwitch()).toBe('off');
  expect(S.askOn()).toBe(false);
});
