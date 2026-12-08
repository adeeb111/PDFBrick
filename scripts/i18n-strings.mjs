// Every English string the app passes through t() or tn() (src/i18n/i18n.ts), for the translators: writes
// src/i18n/strings.json, a sorted list. Each language file (src/i18n/<code>.json) has one entry per string in it, and
// tests/i18n.test.ts fails when one is missing or the list is out of date.
//   npm run i18n
// What counts, read with the TypeScript parser (so comments and strings that look like calls are never taken):
// - the literal text given to t('…'), and to tn(n, '…', '…') as "one|other";
// - names and hints kept in tables and translated where they are shown (TABLES below, by file and property);
// - the text of tool windows (askForm, ctx.form, ask) in src/tools, src/forms and src/app: field label, text (notes),
//   placeholder, choices in options: [['value', 'Label'], …], the title, and the button and intro when they are literal.
// Text built at run time (`… ${x} …`) cannot be looked up by its wording: it stays English for now and is counted.
import ts from 'ts5';
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const OUT = 'src/i18n/strings.json';

/** Tables of English text, by file: the properties whose literal values are shown through t(). `pairs` are properties
 *  holding [key, 'Text'] pairs, of which the second is the text. */
const TABLES = {
  'src/tools/registry.ts': { props: ['label'] },
  'src/ui/views.ts': { props: ['name', 'hint'] },
  'src/ui/settings.ts': { props: ['label', 'hint'] },
  'src/workspaces/settings.ts': { props: ['name', 'what', 'group'] },
  'src/app/start.ts': { props: ['label', 'hint'] },
  'src/app/studios.ts': { props: ['label', 'what'] },
  'src/app/shortcuts.ts': { props: ['group'], pairs: ['keys'] },
  'src/office/templates.ts': { props: ['label', 'hint', 'group'] },
  'src/office/templates-views.ts': { props: ['label', 'hint', 'group'] },
  'src/office/templates-decks.ts': { props: ['label', 'hint', 'group'] },
  'src/office/templates-posters.ts': { props: ['name'] },
  'src/workflow/steps.ts': { props: ['label', 'text'], pairs: ['options'] },
  'src/bricks/builders.ts': { props: ['label', 'text'], pairs: ['options'] },
};
/** Where tool windows are built. */
const FORMS = /^src\/(tools|forms|app)\//;
const FORM_PROPS = new Set(['label', 'text', 'placeholder']);
/** The calls that open a tool window: which arguments are text (title, then the button, then the intro). */
const FORM_CALLS = { askForm: [0, 2, 3], form: [0, 2, 3], ask: [0, 1] };

function files(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...files(p));
    else if (/\.ts$/.test(name) && !/\.d\.ts$/.test(name)) out.push(p);
  }
  return out;
}

/** Every English string, sorted, and how many places pass text built at run time. */
export function collect(root = ROOT) {
  const found = new Set();
  let dynamic = 0;
  const take = node => {
    if (!node) return;
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) { if (/\p{L}/u.test(node.text)) found.add(node.text); }
    else if (ts.isTemplateExpression(node)) dynamic++;
  };
  const literal = node => node && (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) ? node.text : null;
  for (const abs of files(join(root, 'src'))) {
    const file = relative(root, abs).replace(/\\/g, '/');
    const text = readFileSync(abs, 'utf8');
    const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
    const table = TABLES[file], forms = FORMS.test(file);
    const visit = node => {
      if (ts.isCallExpression(node)) {
        const callee = node.expression, a = node.arguments;
        const name = ts.isIdentifier(callee) ? callee.text : ts.isPropertyAccessExpression(callee) ? callee.name.text : '';
        if (ts.isIdentifier(callee) && name === 't') take(a[0]);
        else if (ts.isIdentifier(callee) && name === 'tn') {
          const one = literal(a[1]), other = literal(a[2]);
          if (one != null && other != null) found.add(`${one}|${other}`);
          else if (a[1] || a[2]) dynamic++;
        } else if (forms && Object.hasOwn(FORM_CALLS, name)) {
          for (const i of FORM_CALLS[name]) take(a[i]);
        }
      }
      if (ts.isPropertyAssignment(node) && (ts.isIdentifier(node.name) || ts.isStringLiteral(node.name))) {
        const prop = node.name.text, init = node.initializer;
        if (table?.props.includes(prop) || (forms && FORM_PROPS.has(prop))) take(init);
        if ((table?.pairs?.includes(prop) || (forms && prop === 'options')) && ts.isArrayLiteralExpression(init)) {
          for (const el of init.elements) if (ts.isArrayLiteralExpression(el) && el.elements.length >= 2) take(el.elements[1]);
        }
      }
      // the button's default wording (askForm's Apply, ask's OK)
      if (forms && ts.isParameter(node) && ts.isIdentifier(node.name) && node.name.text === 'ok') take(node.initializer);
      node.forEachChild(visit);
    };
    visit(sf);
  }
  return { strings: [...found].sort(), dynamic };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const { strings, dynamic } = collect();
  writeFileSync(join(ROOT, OUT), JSON.stringify(strings, null, 2) + '\n');
  console.log(`${strings.length} strings written to ${OUT}.`);
  console.log(`${dynamic} strings built at run time stay English.`);
}
