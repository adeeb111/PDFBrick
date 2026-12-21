// The Terminal's commands for what is not a Tool: Inspect's views, Document Fusion and Collect, a document's own
// tests, Draw's sketch engine (convert, tidy, trace), Web Studio, new files and Present. Each does what its button
// does, so everything in the app can be done from the keyboard here as well.
import { state, controller, refresh } from '../app/state';
import { drawings } from '../draw/store';
import { ShError, type AppCmd, type CmdSpec } from './sh';

type Def = (name: string, usage: string, help: string, cmd: AppCmd, o?: CmdSpec) => void;
const INSPECT = ['detective', 'preflight', 'check', 'across', 'fonts', 'structure', 'size', 'compare', 'files', 'twin', 'collect', 'fusion', 'simulator', 'packets', 'history', 'imports', 'sources'];
const OUTPUTS = ['web', 'art', 'sheet', 'slides', 'doc', 'tidy'];

export function registerAppCommands(def: Def, active: () => string) {
  def('inspect', `inspect ${INSPECT.join('|')}`, 'Opens one of Inspect\'s views.', async a => {
    if (!INSPECT.includes(a[0])) throw new ShError(`choose one of: ${INSPECT.join(', ')}`);
    (await import('../workspaces/inspect')).showTab(a[0]); return 0;
  });

  def('found', 'found [--tsv]', 'Prints what Collect finds in the open files and the project\'s workbooks: a row a file (--tsv: tab-separated, for scripts).', async (a, io) => {
    const { rows, cols, failed } = await (await import('../workspaces/collect')).collected();
    for (const f of failed) io.err(`could not read ${f}\n`);
    if (!rows.length) { io.out('nothing found yet: open files with values (invoices, forms, reports)\n'); return 1; }
    const sep = a.includes('--tsv') ? '\t' : '  |  ';
    io.out([['File', ...cols.map(c => c.label)], ...rows.map(r => [r.name, ...cols.map(c => r.values.get(c.key) ?? '')])].map(r => r.join(sep)).join('\n') + '\n');
    return 0;
  });

  def('fuse', 'fuse [values|apply|open]', 'Document Fusion: fuses what Collect finds into the Fused values workbook (again: rebuilds it and lists what would change). values lists them; apply updates the waiting values in text; open shows the view.', async (a, io) => {
    const F = await import('../app/fusion');
    if (a[0] === 'open') { (await import('../workspaces/inspect')).showTab('fusion'); return 0; }
    if (a[0] === 'values') {
      const v = F.values(); if (!v.length) { io.out('no fused values yet: run fuse\n'); return 1; }
      io.out(v.map(x => `${x.file}  ${x.label}  ${x.value}`).join('\n') + '\n'); return 0;
    }
    if (a[0] === 'apply') {
      const w = await F.spanChanges(); const { n, left } = await F.applySpans(w);
      if (left) io.err(`${left} changed meanwhile and left as it is: run fuse again\n`);
      io.out(`${n} place${n === 1 ? '' : 's'} updated in text; values placed on pages: Inspect ▸ Sources (inspect sources)\n`); return 0;
    }
    if (a.length) throw new ShError('fuse, fuse values, fuse apply or fuse open');
    const r = await F.fuse();
    if (!r) { io.out('Collect found no values yet: open files with values first (found shows what Collect finds)\n'); return 1; }
    for (const f of r.failed) io.err(`could not read ${f}\n`);
    const { changes: w, missing } = await F.spanReview();
    if (missing.length) io.err(`${missing.length} live value${missing.length === 1 ? '' : 's'} in text with no source here: kept as written\n`);
    io.out(`fused ${r.rows} row${r.rows === 1 ? '' : 's'}; ${r.waiting} change${r.waiting === 1 ? '' : 's'} wait for approval\n`);
    for (const x of w) io.out(`  ${x.doc} page ${x.page + 1}: ${x.was} → ${x.now}\n`);
    if (w.length) io.out('fuse apply updates them\n');
    return 0;
  });

  def('doctests', 'doctests [file]', 'Runs a file\'s own tests (Inspect ▸ Before sending ▸ Tests) and prints each result; fails when one fails.', async (a, io) => {
    const id = a.length ? findDoc(a[0]) : active();
    const { runTests, testName } = await import('../app/doc-tests');
    const { results } = await runTests(controller.current(id).bytes);
    if (!results.length) { io.out('this file has no tests yet\n'); return 0; }
    for (const r of results) io.out(`${r.ok ? 'ok  ' : 'FAIL'}  ${testName(r.test)}${r.test.v ? ` ${r.test.v}` : ''}${r.ok ? '' : `: ${r.why}`}\n`);
    const bad = results.filter(r => !r.ok).length;
    io.out(`${results.length - bad} of ${results.length} pass\n`);
    return bad ? 1 : 0;
  });

  def('sketch', `sketch list|${OUTPUTS.join('|')} [--phone N]`, 'Draw\'s Convert on the page in view: list prints the parts found; web, art (hand-drawn web page), sheet, slides and doc make that; tidy makes rough shapes clean. --phone N: page N is the hand-drawn page on phones.', async (a, io) => {
    const id = active(), i = state.currentPage, what = a[0] ?? 'list';
    const S = await import('../workspaces/sketch-check');
    const c = { page: () => drawings.page(id, i), pageCount: controller.current(id).pageCount, pageAt: (n: number) => drawings.page(id, n), index: i, sheetName: (n: number) => drawings.page(id, n).title || `Sheet ${n + 1}`, size: { w: 0, h: 0 }, key: `${id}:${i}`, name: controller.get(id).name, change: (fn: (p: import('../draw/model').DPage) => void) => drawings.change(id, i, fn) };
    const pieces = S.piecesOf(c);
    if (what === 'list') {
      if (!pieces.length) { io.out('nothing found: draw boxes, scribbled lines, an X for a picture, a grid for a table\n'); return 1; }
      io.out(pieces.map(q => `${q.kind.padEnd(8)} ${Math.round(q.x)},${Math.round(q.y)}  ${Math.round(q.w)}×${Math.round(q.h)}${q.unsure ? '  (a guess)' : ''}${q.text ? `  "${q.text}"` : ''}${q.rows ? `  ${q.rows.length}×${q.rows[0]?.length ?? 0} table` : ''}`).join('\n') + '\n');
      return 0;
    }
    if (!OUTPUTS.includes(what)) throw new ShError(`sketch list, or one of: ${OUTPUTS.join(', ')}`);
    const ph = a.indexOf('--phone'), phone = ph >= 0 ? Number(a[ph + 1]) - 1 : null;
    if (phone != null && !(phone >= 0 && phone < c.pageCount && phone !== i)) throw new ShError('--phone needs another page of this file, for example --phone 2');
    await S.make(what, c, pieces, undefined, phone);
    return 0;
  });

  def('trace', 'trace [all]', 'Turns the picture selected in Draw (all: every picture on the page) into filled shapes.', async (a, io) => {
    const id = active(), i = state.currentPage, p = drawings.page(id, i);
    const { uid } = await import('../draw/model'), { tracePicture } = await import('../draw/trace');
    const sel = (await import('../workspaces/draw')).selection();
    const pics = a[0] === 'all' ? p.pics : p.pics.filter(x => sel.has(x.id));
    if (!pics.length) throw new ShError(a[0] === 'all' ? 'this page has no pictures' : 'select a picture in Draw first, or say trace all');
    let n = 0;
    for (const pic of pics) {
      const shapes = await tracePicture(pic.src, { x: pic.x, y: pic.y, w: pic.w, h: pic.h }, () => uid('K:'));
      if (!shapes?.length) { io.err('a picture could not be traced\n'); continue; }
      drawings.change(id, i, q => { q.pics = q.pics.filter(x => x.id !== pic.id); q.ink.push(...shapes); }); n += shapes.length;
    }
    io.out(`traced into ${n} shape${n === 1 ? '' : 's'}; undo gives the pictures back\n`); return 0;
  });

  def('studio', 'studio [site|blank]', 'Opens Web Studio: its start screen, the new website form (site), or a blank page.', async a => {
    if (a[0] && a[0] !== 'site' && a[0] !== 'blank') throw new ShError('studio, studio site or studio blank');
    await (await import('../web/studio')).openStudio();
    if (a[0]) document.querySelector<HTMLElement>(`.webstudio [data-w="${a[0] === 'site' ? 'newsite' : 'blank'}"]`)?.click();
    return 0;
  });

  def('new', 'new doc|sheet|slides|drawing', 'Makes a new Write document, spreadsheet, presentation or drawing.', async a => {
    const NF = await import('../office/newfile');
    if (a[0] === 'doc') await NF.newDocument();
    else if (a[0] === 'sheet') await NF.newSpreadsheet();
    else if (a[0] === 'slides') await NF.newPresentation();
    else if (a[0] === 'drawing') await (await import('../workspaces/draw')).newBlankDrawing();
    else throw new ShError('new doc, new sheet, new slides or new drawing');
    return 0;
  });

  def('present', 'present [page] [--presenter]', 'Shows the file in view full screen from a page (the presenter view with notes: --presenter).', async a => {
    const id = active(), n = Number(a.find(x => /^\d+$/.test(x)) ?? state.currentPage + 1) - 1;
    if (!(n >= 0 && n < controller.current(id).pageCount)) throw new ShError('no such page');
    (await import('../workspaces/present')).present({ docId: id, page: n, notes: true, presenter: a.includes('--presenter') });
    return 0;
  });

  def('draw', 'draw [convert|find|keys]', 'Opens Draw on the file in view; convert opens the sketch check step, find the find bar, keys the list of keys.', async a => {
    if (a.length && !['convert', 'find', 'keys'].includes(a[0])) throw new ShError('draw, draw convert, draw find or draw keys');
    active(); state.workspace = 'draw'; refresh('chrome', 'workspace', 'doc');
    if (!a.length) return 0;
    /* Draw is loaded and drawn first: on a slow PC that takes a while */
    const stage = await new Promise<HTMLElement | null>(res => {
      const from = Date.now(), look = () => { const s = document.querySelector<HTMLElement>('.drawstage'), ready = s && (a[0] !== 'convert' || document.querySelector('[data-act="sketch"]')); if (ready || Date.now() - from > 10_000) res(ready ? s : null); else setTimeout(look, 100); };
      setTimeout(look, 150);
    });
    if (!stage) throw new ShError('Draw did not open in time: try again once it is in view');
    if (a[0] === 'convert') document.querySelector<HTMLElement>('[data-act="sketch"]')?.click();
    else if (a[0] === 'find') stage.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', code: 'KeyF', ctrlKey: true, bubbles: true }));
    else stage.dispatchEvent(new KeyboardEvent('keydown', { key: '?', bubbles: true }));
    return 0;
  });

  function findDoc(name: string) {
    const d = controller.list().find(x => x.name.toLowerCase() === name.toLowerCase() || x.name.toLowerCase() === `${name.toLowerCase()}.pdf`);
    if (!d) throw new ShError(`${name}: not an open file (ls /files lists them)`);
    return d.id;
  }
}
