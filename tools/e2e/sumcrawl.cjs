// node sumcrawl.cjs cr-*.json : compact summary of crawler results
const fs = require('fs');
for (const f of process.argv.slice(2)) {
  let r; try { r = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { console.log(f, 'NOT JSON:', fs.readFileSync(f, 'utf8').slice(0, 300)); continue; }
  if (r.threw) { console.log(f, 'THREW', r.threw.slice(0, 400)); continue; }
  const o = r.out;
  console.log(`== ${o.surface}: ${o.clicked}/${o.controls} clicked, ${o.opened} opened windows, native: ${o.native.join(', ') || '-'}`);
  for (const p of o.problems) console.log('  PROBLEM', p.control, JSON.stringify(p.errors || p.layout || p.menuLayout).slice(0, 400));
  if (o.slow.length) console.log('  slow:', o.slow.slice(0, 8).join(' | '));
  if (o.heavy.length) console.log('  heavy:', o.heavy.slice(0, 6).join(' | '));
  if (o.skipped.length) console.log('  skipped:', o.skipped.slice(0, 6).join(' | '));
  if (o.surfaceAudit.length) console.log('  layout:', JSON.stringify(o.surfaceAudit).slice(0, 400));
  if (r.errors) console.log('  stray errors:', JSON.stringify(r.errors).slice(0, 300));
}
