# Builds the "Learn how this tool works" drawings and text from short.py (pictures first) and long.py (Read more):
#   src/tools/how.ts            the card in the app, PDFBrick Web and the website's tool pages
#   content/how-it-works/*.md   the same articles for the website (search engines read the Read more text)
# Run from the repository root:  python3 tools/how-it-works/build.py
# Facts in the articles are checked against the code each one lists; change both together.
import html, json, os, re, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from short import A
import batch3  # the rest of the tools: adds to A, RUN and FAIL
from figs import steps, device
from runfail import RUN, FAIL
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
e = html.escape

# every tool has a card, and every card a tool
reg = open(os.path.join(ROOT, 'src', 'tools', 'registry.ts'), encoding='utf-8').read()
tools, cards = set(re.findall(r"\bt\(\{ id: '([a-z0-9-]+)'", reg)), {a['id'] for a in A}
if tools != cards: sys.exit(f'No card: {sorted(tools - cards)}; no such tool: {sorted(cards - tools)}')

out = {}
for a in A:
    out[a['id']] = {'q': a['q'], 'figs': [[fig, cap] for fig, cap in a['figs']], 'steps': steps(a['steps']),
                    **({'note': a['note']} if a['note'] else {}), **({'more': [[h, p] for h, p in a['more']]} if a.get('more') else {}),
                    'run': [list(x) for x in RUN.get(a['id'], [])], 'fail': [list(x) for x in FAIL.get(a['id'], [])],
                    'code': a['src']}
ts = ('// Made by tools/how-it-works/build.py from short.py and long.py. Change those and run it again; edits here are lost.\n'
      '// The pictures use the app\'s colour names (styles.css), so they follow the accent colour and dark mode.\n\n'
      'export interface How {\n  /** the question the card opens with */\n  q: string;\n  /** drawings (inline SVG) with a one-line caption each */\n  figs: [svg: string, caption: string][];\n'
      '  /** the numbered steps, drawn */\n  steps: string;\n  note?: string;\n  /** Read more: the longer text, folded */\n  more?: [heading: string, text: string][];\n'
      '  /** While it runs: [icon, line]; icons are bg, bar, check, clock, undo, file and stop */\n  run: [icon: string, line: string][];\n'
      '  /** If it fails: [what the person sees, what it means and what to do] */\n  fail: [problem: string, fix: string][];\n'
      '  /** the files that do it, from the repository root */\n  code: string[];\n}\n\n'
      f'export const HOW: Record<string, How> = {json.dumps(out, ensure_ascii=False, indent=1)};\n')
open(os.path.join(ROOT, 'src', 'tools', 'how.ts'), 'w', encoding='utf-8', newline='\n').write(ts)

md_dir = os.path.join(ROOT, 'content', 'how-it-works')
os.makedirs(md_dir, exist_ok=True)
for a in A:
    parts = [f'<figure>{fig}<figcaption>{e(cap)}</figcaption></figure>' for fig, cap in a['figs']]
    parts.append(f'<figure>{steps(a["steps"])}</figure>')
    if a['note']: parts.append(f'<p class="note">{e(a["note"])}</p>')
    # (a rights server is told the title, the key and the names: said as it is)
    if a['id'] == 'protect-people': parts.append('<p class="note">The document stays on your device. Your server gets its title, its key and the names.</p>')
    else: parts.append(f'<figure class="dev">{device()}<figcaption>On your device. Nothing uploaded.</figcaption></figure>')
    more = ''.join(f'\n### {h}\n\n{p}\n' for h, p in (a.get('more') or []))
    runs = ''.join(f'- {line}\n' for _, line in RUN.get(a['id'], []))
    fails = ''.join(f'- **{p}**: {f}\n' for p, f in FAIL.get(a['id'], []))
    # sections written by hand for the website (their headings are none of the made ones) stay as they are
    path = os.path.join(md_dir, f"{a['id']}.md")
    was = open(path, encoding='utf-8').read() if os.path.exists(path) else ''
    own = ''.join(x.rstrip() + '\n\n' for x in re.findall(r'^## .*?(?=^## |\Z)', was, re.S | re.M)
                  if x.split('\n', 1)[0][3:] not in (a['q'], 'While it runs', 'If it fails', 'Read more') and f'question: {x.split(chr(10), 1)[0][3:]}\n' not in was)
    open(path, 'w', encoding='utf-8', newline='\n').write(
        f"---\ntool: {a['id']}\ntitle: How {a['title']} works\nquestion: {a['q']}\nchecked_against: [{', '.join(a['src'])}]\n---\n\n"
        f"## {a['q']}\n\n{''.join(parts)}\n\n{own}## While it runs\n\n{runs}\n## If it fails\n\n{fails}\n## Read more\n{more}")
print(f'{len(A)} tools: src/tools/how.ts and content/how-it-works/')
