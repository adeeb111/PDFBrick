import { describe, it, expect } from 'vitest';
import { asText } from '../src/workflow/inputs';
import { loopProblem } from '../src/workflow/watch';

describe('workflow review fixes', () => {
  it('reads UTF-16 text and refuses binary without NULs', () => {
    const u16 = new Uint8Array([0xff, 0xfe, 0x68, 0x00, 0x69, 0x00]);
    expect(asText(u16, false)).toBe('hi');
    expect(asText(new TextEncoder().encode('plain text\n'), false)).toBe('plain text\n');
    expect(asText(new Uint8Array([0xc3, 0x28, 0x01, 0x02]), false)).toBeNull();
  });
  it('finds a loop through a folder inside another watch’s results', () => {
    const a = { flowId: 'A', inDir: 'C:/a', outDir: 'C:/b' } as Parameters<typeof loopProblem>[0];
    const b = { flowId: 'B', inDir: 'C:/b/sub', outDir: 'C:/a' } as Parameters<typeof loopProblem>[0];
    expect(loopProblem(b, [a])).toMatch(/circles/);
  });
});
