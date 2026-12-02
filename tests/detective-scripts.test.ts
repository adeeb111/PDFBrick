import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName, PDFString, PDFArray } from 'pdf-lib';
import { countScripts, countActions, investigate } from '../src/inspect/detective';

describe('Detective: JavaScript count', () => {
  it('counts each script once, inline or on its own, document-level or on a link', async () => {
    const doc = await PDFDocument.create();
    const page = doc.addPage();
    const c = doc.context;
    /* two document-level scripts in the name tree, one an object of its own and one written inline */
    const own = c.register(c.obj({ S: 'JavaScript', JS: PDFString.of('app.alert(1)') }));
    const names = c.obj({ Names: [PDFString.of('a'), own, PDFString.of('b'), c.obj({ S: 'JavaScript', JS: PDFString.of('app.alert(2)') })] });
    doc.catalog.set(PDFName.of('Names'), c.obj({ JavaScript: names }));
    /* a link whose action is written inline */
    const link = c.register(c.obj({ Type: 'Annot', Subtype: 'Link', Rect: [0, 0, 10, 10], A: c.obj({ S: 'JavaScript', JS: PDFString.of('x()') }) }));
    page.node.set(PDFName.of('Annots'), c.obj([link]) as PDFArray);
    /* the same script object reached twice (an open action too) */
    doc.catalog.set(PDFName.of('OpenAction'), own);
    expect(countScripts(doc)).toBe(3);
    const again = await PDFDocument.load(await doc.save());
    expect(countScripts(again)).toBe(3);
  });

  it('reports media that can play, and does not say nothing can run when there is some', async () => {
    const doc = await PDFDocument.create(), page = doc.addPage(), c = doc.context;
    const clip = c.register(c.flateStream('media'));
    /* a screen comment with the action that plays it (one piece of media), a sound comment, and a link that plays */
    const screen = c.register(c.obj({ Type: 'Annot', Subtype: 'Screen', Rect: [0, 0, 10, 10], A: c.obj({ S: 'Rendition', R: c.obj({ S: 'MR' }) }) }));
    const sound = c.register(c.obj({ Type: 'Annot', Subtype: 'Sound', Rect: [0, 0, 10, 10], Sound: clip }));
    const link = c.register(c.obj({ Type: 'Annot', Subtype: 'Link', Rect: [0, 0, 10, 10], A: c.obj({ S: 'Movie', T: PDFString.of('clip') }) }));
    page.node.set(PDFName.of('Annots'), c.obj([screen, sound, link]) as PDFArray);
    expect(countActions(doc).media).toBe(3);
    expect(countActions(doc).js).toBe(0);
    const s = await investigate(await doc.save(), { withDoc: async () => { throw new Error('no renderer in this test'); } } as never);
    const active = s.find(x => x.id === 'active')!.findings;
    expect(active.some(f => /3 sounds, movies or other media/.test(f.title) && f.level === 'warn')).toBe(true);
    expect(active.map(f => f.detail).join(' ')).not.toContain('Nothing in the file can run code.');
  });

  it('finds none in a plain file', async () => {
    const doc = await PDFDocument.create();
    doc.addPage();
    expect(countScripts(doc)).toBe(0);
  });
});

describe('Detective: links, launches and form sends written inside a link are counted', () => {
  it('counts inline /URI, /Launch and /SubmitForm actions', async () => {
    const { PDFDocument, PDFName } = await import('pdf-lib');
    const { countActions } = await import('../src/inspect/detective');
    const d = await PDFDocument.create(), p = d.addPage([200, 200]);
    const link = (a: Record<string, unknown>) => d.context.register(d.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [0, 0, 10, 10], A: a } as never));
    p.node.set(PDFName.of('Annots'), d.context.obj([link({ S: 'URI', URI: 'https://example.com' }), link({ S: 'Launch', F: 'calc.exe' }), link({ S: 'SubmitForm', F: 'https://example.com/f' })]));
    const back = await PDFDocument.load(await d.save());
    expect(countActions(back)).toEqual({ js: 0, launch: 1, uri: 1, submit: 1, fileLink: 0, remote: 0, media: 0 });
  });

  it('counts script links as scripts, file and network links apart, and actions that open other files (PT-053, PT-054)', async () => {
    const { PDFDocument, PDFName, PDFHexString } = await import('pdf-lib');
    const { countActions } = await import('../src/inspect/detective');
    const d = await PDFDocument.create(), p = d.addPage([200, 200]);
    const link = (a: Record<string, unknown>) => d.context.register(d.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [0, 0, 10, 10], A: a } as never));
    p.node.set(PDFName.of('Annots'), d.context.obj([
      link({ S: 'URI', URI: PDFString.of('javascript:alert(1)') }),
      link({ S: 'URI', URI: PDFHexString.fromText(' VBScript:x') }),
      link({ S: 'URI', URI: PDFString.of('file:///C:/Windows/win.ini') }),
      link({ S: 'URI', URI: PDFHexString.fromText('\\\\host\\share\\a.pdf') }),
      link({ S: 'URI', URI: PDFString.of('https://example.com') }),
      link({ S: 'GoToR', F: PDFString.of('\\\\host\\share\\b.pdf'), D: [0, PDFName.of('Fit')] }),
      link({ S: 'GoToE', D: [0, PDFName.of('Fit')] }),
      link({ S: 'ImportData', F: PDFString.of('data.fdf') }),
    ]));
    const back = await PDFDocument.load(await d.save());
    expect(countActions(back)).toEqual({ js: 2, launch: 0, uri: 1, submit: 0, fileLink: 2, remote: 3, media: 0 });
  });
});

describe('Detective: scripts outside actions', () => {
  it('an XFA form with scripts, and a 3D model with its script, are not "nothing can run code"', async () => {
    const doc = await PDFDocument.create(), page = doc.addPage(), c = doc.context;
    const xfa = c.register(c.flateStream('<template><subform><script contentType="application/x-javascript">app.alert(1)</script></subform></template>'));
    doc.catalog.set(PDFName.of('AcroForm'), c.obj({ Fields: [], XFA: [PDFString.of('template'), xfa] }));
    const d3 = c.register(c.stream('U3D', { Type: '3D', Subtype: 'U3D', OnInstantiate: c.register(c.stream('x()')) }));
    page.node.set(PDFName.of('Annots'), c.obj([c.register(c.obj({ Type: 'Annot', Subtype: '3D', Rect: [0, 0, 10, 10], '3DD': d3 }))]) as PDFArray);
    expect(countActions(doc)).toMatchObject({ js: 1, media: 1 });
    const s = await investigate(await doc.save(), { withDoc: async () => { throw new Error('no renderer in this test'); } } as never);
    const active = s.find(x => x.id === 'active')!.findings;
    expect(active.some(f => /JavaScript: 2 scripts/.test(f.title))).toBe(true);
    expect(active.map(f => f.detail).join(' ')).not.toContain('Nothing in the file can run code.');
  });
});
