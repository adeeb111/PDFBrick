import { describe, it, expect } from 'vitest';
import { VIEW_TEMPLATES } from '../src/office/templates-views';
import { TEMPLATES } from '../src/office/templates';
import { PACK_KEYS } from '../src/ui/views';

describe('view templates', () => {
  it('have unique ids, real packs and a known editor', () => {
    const ids = [...VIEW_TEMPLATES.map(t => t.id), ...TEMPLATES.map(t => t.id)];
    expect(new Set(ids).size).toBe(ids.length);
    for (const t of VIEW_TEMPLATES) {
      expect(PACK_KEYS).toContain(t.pack);
      expect(['Write', 'Sheets', 'Slides', 'Draw']).toContain(t.where);
    }
  });
  it('give every file kind something to pick', () => {
    for (const w of ['Write', 'Sheets', 'Slides', 'Draw']) expect(VIEW_TEMPLATES.filter(t => t.where === w).length).toBeGreaterThan(2);
  });
});
