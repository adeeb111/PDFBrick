// Builds the site as it is published (the app under site/app, as the Pages workflow does) and checks every link the
// page makes into the app: each tool tile's #tool=… is a tool the app has. Run with: npm run site
import { execFileSync } from 'node:child_process';
import { rmSync, cpSync, readFileSync, existsSync, readdirSync } from 'node:fs';

// vite's own script run by this node: npx is npx.cmd on Windows, which execFileSync cannot start without a shell
execFileSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build'], { stdio: 'inherit' });
rmSync('site/app', { recursive: true, force: true });
cpSync('dist', 'site/app', { recursive: true });
for (const f of readdirSync('site/app', { recursive: true })) if (String(f).endsWith('.map')) rmSync(`site/app/${f}`);

const page = readFileSync('site/index.html', 'utf8');
const registry = readFileSync('src/tools/registry.ts', 'utf8');
const ids = new Set([...registry.matchAll(/\bid: '([\w-]+)'/g)].map(m => m[1]));
const linked = [...page.matchAll(/href="app\/#tool=([\w-]+)"/g)].map(m => m[1]);
const missing = [...new Set(linked)].filter(id => !ids.has(id));
const problems = [];
if (!existsSync('site/app/index.html')) problems.push('site/app/index.html was not made');
if (missing.length) problems.push(`tiles link to tools the app does not have: ${missing.join(', ')}`);
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log(`site/app built; ${new Set(linked).size} tool links all point at tools the app has. Open site/index.html through a local server to click through.`);
