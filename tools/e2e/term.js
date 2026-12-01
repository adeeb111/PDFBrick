// Types commands into the Terminal (one per line of arg) and returns what each printed.
if (!$('.term-head')) { (await mod('terminal/terminal.ts')).toggleTerminal(); await sleep(800); }
const input = () => $$('.term-pane input, .term input, input.term-in').filter(visible)[0] || $$('.term-head ~ * input, [class*=term] input').filter(visible)[0];
const outEl = () => $$('.term-out').filter(visible)[0];
const out = [];
for (const cmd of arg.split('\n').map(s => s.trim()).filter(Boolean)) {
  const i = input(); if (!i) return { error: 'no terminal input', html: ($('.term-head')?.parentElement?.className || '') };
  const before = outEl().textContent.length;
  i.focus(); i.value = cmd; i.dispatchEvent(new Event('input', { bubbles: true }));
  i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  // wait until the output stops growing (and the prompt is back)
  let last = -1, still = 0;
  for (let k = 0; k < 600 && still < 20; k++) { await sleep(100); const n = outEl().textContent.length; still = n === last ? still + 1 : 0; last = n; }
  out.push({ cmd, said: outEl().textContent.slice(before).replace(/^\s*\S*\$\s*/, '').slice(0, 1500) });
}
return { out, errors: errs() };
