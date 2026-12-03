# Drawing templates for the tools whose idea fits a common shape. Each takes the tool's own details, so two cards
# made from one template still show different things.
from figs import *

def strip(before, after, cap_before='', cap_after='', bookmark_at=None):
    """Pages before → after. Each page is a label; a label starting with '!' is marked (accent), '-' is crossed out,
    '_' is blank (no lines)."""
    def row(items, x0, y, w=24, gap=6):
        b = ''
        for k, s in enumerate(items):
            x = x0 + k * (w + gap); kind = s[:1] if s[:1] in '!-_' else ''; lab = s[1:] if kind else s
            mark = kind in ('!', '-')
            b += page(x, y, w, w * 1.3, TINT if mark else CARD, BRICK if mark else LINE)
            if kind != '_': b += lines(x + 5, y + 9, w - 10, 3, gap=6, color=INK2 if not mark else BRICK, sw=2)
            if kind == '-': b += f'<path d="M{x+3} {y+4} L{x+w-3} {y+w*1.3-4} M{x+w-3} {y+4} L{x+3} {y+w*1.3-4}" stroke="{BRICK}" stroke-width="1.8" stroke-linecap="round"/>'
            b += text(x + w / 2, y + w * 1.3 + 13, lab, 10, INK2)
        return b, x0 + len(items) * (w + gap) - gap
    n = max(len(before), len(after)); w = 24 if n <= 5 else max(14, int(150 / n) - 6)
    b1, e1 = row(before, 12, 16, w); x2 = 214
    b2, e2 = row(after, x2, 16, w)
    b = b1 + arrow(min(e1 + 8, 186), 32, 204, 32, BRICK) + b2
    if bookmark_at is not None: b += f'<path d="M{x2 + bookmark_at*(w+6) + w - 8} 16 v10 l3 -2.5 l3 2.5 v-10 z" fill="{BRICK}"/>'
    if cap_before: b += text(12 + (e1 - 12) / 2, 86, cap_before, 11, INK, weight=500)
    if cap_after: b += text(x2 + (e2 - x2) / 2, 86, cap_after, 11, INK, weight=500)
    return svg(96, b, f'{cap_before} → {cap_after}'.strip(' →'))

def on_page(spots, side_lines=(), label='', faint=False):
    """One page with things placed on it: spots are (where, text, kind), where is tl/tc/tr/c/bl/bc/br, kind is 'text',
    'box' (a stamp), 'qr' or 'pic'. side_lines: up to 4 short lines of text beside the page."""
    px, py, pw, ph = 40, 10, 110, 140
    b = page(px, py, pw, ph) + lines(px + 16, py + 34, pw - 32, 8, gap=9, color=LINE)
    pos = {'tl': (px + 12, py + 16, 'start'), 'tc': (px + pw / 2, py + 16, 'middle'), 'tr': (px + pw - 12, py + 16, 'end'),
           'c': (px + pw / 2, py + ph / 2, 'middle'), 'bl': (px + 12, py + ph - 10, 'start'), 'bc': (px + pw / 2, py + ph - 10, 'middle'), 'br': (px + pw - 12, py + ph - 10, 'end')}
    for where, s, kind in spots:
        x, y, a = pos[where]
        if kind == 'text': b += text(x, y, s, 8, BRICK, a, 600)
        elif kind == 'box':
            w = len(s) * 6 + 12; bx = x - (w if a == 'end' else w / 2 if a == 'middle' else 0)
            b += f'<rect x="{bx}" y="{y-12}" width="{w}" height="18" rx="3" fill="none" stroke="{BRICK}" stroke-width="1.6" transform="rotate(-6 {bx + w/2} {y-3})"/>'
            b += f'<text x="{bx + w/2}" y="{y+1}" font-size="9" fill="{BRICK}" text-anchor="middle" font-weight="700" transform="rotate(-6 {bx + w/2} {y-3})">{e(s)}</text>'
        elif kind == 'qr':
            bx = x - (24 if a == 'end' else 12 if a == 'middle' else 0); by = y - 26
            b += f'<rect x="{bx}" y="{by}" width="24" height="24" fill="#fff" stroke="{INK2}" stroke-width=".6"/>'
            for (cx, cy) in [(0, 0), (16, 0), (0, 16)]: b += f'<rect x="{bx+cx+2}" y="{by+cy+2}" width="6" height="6" fill="#16181D"/>'
            for (cx, cy) in [(11, 4), (13, 11), (17, 14), (10, 17), (19, 19), (12, 20)]: b += f'<rect x="{bx+cx}" y="{by+cy}" width="2.5" height="2.5" fill="#16181D"/>'
        elif kind == 'pic':
            bx = x - (30 if a == 'end' else 15 if a == 'middle' else 0); b += picture(bx, y - 22, 30, 22)
    for i, s in enumerate(side_lines[:4]):
        b += text(176, 44 + i * 18, s, 11 if i else 12, BRICK if i == 0 else INK2, 'start', 600 if i == 0 else 400)
    if label: b += text(px + pw / 2, py + ph + 16, label, 11, INK, weight=500)
    return svg(176, b, (label + ': ' if label else '') + ', '.join(s for _, s, _ in spots))

def report(rows, title='', bars=False):
    """A small result table, as the tool shows it: rows of (label, value[, fraction for a bar])."""
    b = ''
    if title: b += text(20, 18, title, 12, BRICK, 'start', 600)
    y0 = 30 if title else 10
    for i, r in enumerate(rows):
        y = y0 + i * 24
        b += f'<rect x="14" y="{y}" width="332" height="22" rx="4" fill="{CHIP if i % 2 == 0 else CARD}"/>'
        b += text(24, y + 15, r[0], 11, INK2, 'start')
        if bars and len(r) > 2:
            b += f'<rect x="170" y="{y+7}" width="100" height="8" rx="4" fill="{LINE}"/><rect x="170" y="{y+7}" width="{100*r[2]:.0f}" height="8" rx="4" fill="{BRICK}"/>'
            b += text(336, y + 15, r[1], 11, INK, 'end', 600)
        else: b += text(336, y + 15, r[1], 11, INK, 'end', 600)
    return svg(y0 + len(rows) * 24 + 8, b, (title + ': ' if title else '') + '; '.join(f'{r[0]} {r[1]}' for r in rows))

def convert(a, mid, z, a_cap='', mid_cap='', z_cap='', a_kind='doc', z_kind='doc'):
    """File → what does the work → file. kind: doc (a page with a word on it), pic (a picture), pages (a small stack)."""
    def thing(x, kind, word, accent):
        if kind == 'pic': return picture(x + 4, 22, 50, 40)
        s = ''
        if kind == 'pages':
            for k in (2, 1): s += page(x + k * 5, 14 - k * 3, 50, 64)
        s += page(x, 14, 50, 64, TINT if accent else CARD, BRICK if accent else LINE)
        return s + text(x + 25, 52, word, 11, BRICK if accent else INK, weight=700)
    b = thing(18, a_kind, a, False) + arrow(78, 46, 100, 46)
    b += f'<rect x="108" y="22" width="144" height="48" rx="8" fill="{TINT}" stroke="{BRICK}"/>'
    parts = mid.split('\n')
    for k, p in enumerate(parts): b += text(180, 46 - (len(parts) - 1) * 8 + k * 16 + 4, p, 11, INK, weight=600)
    b += arrow(260, 46, 282, 46) + thing(290, z_kind, z, True)
    # the outer captions keep inside the drawing: the first starts at its left edge, the last ends at its right edge
    if a_cap: b += text(14, 98, a_cap, 10.5, INK2, 'start')
    if mid_cap: b += text(180, 98, mid_cap, 10.5, INK2)
    if z_cap: b += text(346, 98, z_cap, 10.5, INK2, 'end')
    return svg(108, b, f'{a} → {mid.replace(chr(10), " ")} → {z}')

def removed(items, kept=(), left_cap='', right_cap=''):
    """What is taken out (struck through, accent) and what stays (ticked)."""
    b = ''
    for i, s in enumerate(items[:6]):
        y = 14 + i * 20
        b += text(22, y + 10, s, 11, INK2, 'start') + f'<path d="M18 {y+6} h{len(s)*6.0+8:.0f}" stroke="{BRICK}" stroke-width="1.6"/>'
    for i, s in enumerate(kept[:6]):
        y = 14 + i * 20
        b += tick(200, y + 6, r=6) + text(212, y + 10, s, 11, INK, 'start')
    h = 14 + max(len(items[:6]), len(kept[:6])) * 20
    if left_cap: b += text(22, h + 10, left_cap, 11, INK, 'start', 500)
    if right_cap: b += text(196, h + 10, right_cap, 11, INK, 'start', 500)
    return svg(h + 20, b, f'{left_cap}: ' + ', '.join(items) + (f'; {right_cap}: ' + ', '.join(kept) if kept else ''))

def sheet(cells, paper='', note='', cut=False):
    """Pages laid out on one sheet: cells is (cols, rows, labels). For pages per sheet, booklets and posters."""
    cols, rows, labels = cells
    W, H = 150, 106 if cols >= rows else 140
    x0, y0 = 30, 12
    b = f'<rect x="{x0}" y="{y0}" width="{W}" height="{H}" rx="3" fill="{CARD}" stroke="{INK2}" stroke-width="1"/>'
    cw, ch = W / cols, H / rows
    for r in range(rows):
        for c in range(cols):
            k = r * cols + c; lab = labels[k] if k < len(labels) else ''
            x, y = x0 + c * cw + 4, y0 + r * ch + 4
            b += f'<rect x="{x:.0f}" y="{y:.0f}" width="{cw-8:.0f}" height="{ch-8:.0f}" rx="2" fill="{TINT if lab else CHIP}" stroke="{BRICK if lab else LINE}" stroke-width=".8" stroke-dasharray="{"3 2" if cut else "0"}"/>'
            if lab: b += text(x + (cw - 8) / 2, y + (ch - 8) / 2 + 4, lab, 11, BRICK, weight=700)
    if paper: b += text(x0 + W / 2, y0 + H + 16, paper, 11, INK, weight=500)
    for i, s in enumerate(note.split('\n') if note else []):
        b += text(204, 44 + i * 17, s, 11, INK if i == 0 else INK2, 'start', 600 if i == 0 else 400)
    return svg(y0 + H + 26, b, f'{paper}: ' + ', '.join(l for l in labels if l))
