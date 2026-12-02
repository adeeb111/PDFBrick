import { describe, it, expect } from 'vitest';
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';
import { offlineOoxml } from '../src/tools/convert/office-to-pdf';

describe('Word, PowerPoint and Excel files are converted without fetching anything (PT-497)', () => {
  it('points links to templates, pictures and files on other computers nowhere, and keeps web links', async () => {
    const rels = `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/attachedTemplate" Target="\\\\host\\share\\t.dotx" TargetMode="External"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="http://example.com/a.png" TargetMode="External"/>
<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://example.com/" TargetMode="External"/>
<Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;
    const docx = zipSync({ 'word/_rels/settings.xml.rels': strToU8(rels), 'word/document.xml': strToU8('<w:document/>') });
    const out = strFromU8(unzipSync(await offlineOoxml(docx))['word/_rels/settings.xml.rels']);
    expect(out).not.toContain('\\\\host');
    expect(out).not.toContain('example.com/a.png');
    expect(out).toContain('Target="https://example.com/"');
    expect(out).toContain('Target="styles.xml"');
    expect(out.match(/removed-link/g)).toHaveLength(2);
  });

  it('leaves a file with nothing outside it, or not a package, as it was', async () => {
    const plain = zipSync({ 'word/document.xml': strToU8('<w:document/>') });
    expect(await offlineOoxml(plain)).toBe(plain);
    const junk = new Uint8Array([1, 2, 3]);
    expect(await offlineOoxml(junk)).toBe(junk);
  });
});
