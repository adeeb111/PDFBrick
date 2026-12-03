# Drawings for the how-it-works articles. Every colour is the page's own (var(--…)), so they follow light and dark.
import html
# The app's own colour names (src/styles.css), so a drawing follows the person's accent colour and dark mode; the
# website's card maps them to its palette. The fallbacks are the light brick theme.
INK, INK2, LINE, CARD, BRICK, TINT, CHIP, ON = ('var(--text,#1D1D1F)', 'var(--muted,#636366)', 'var(--line,#E5E5EA)',
    'var(--surface,#fff)', 'var(--accent,#A6321F)', 'var(--accent-tint,#F6E9E4)', 'var(--track,#EBEBF0)', 'var(--on-accent,#fff)')
W = 360
e = html.escape

def svg(h, body, label):
    return f'<svg class="how-fig" viewBox="0 0 {W} {h}" role="img" aria-label="{e(label)}" font-family="inherit">{body}</svg>'

def text(x, y, s, size=12, fill=INK2, anchor='middle', weight=400):
    return f'<text x="{x}" y="{y}" font-size="{size}" fill="{fill}" text-anchor="{anchor}" font-weight="{weight}">{e(s)}</text>'

def page(x, y, w=54, h=70, fill=CARD, stroke=LINE, sw=1):
    f = min(12, w * .22)
    return (f'<path d="M{x} {y} H{x+w-f} L{x+w} {y+f} V{y+h} H{x} Z" fill="{fill}" stroke="{stroke}" stroke-width="{sw}" stroke-linejoin="round"/>'
            f'<path d="M{x+w-f} {y} V{y+f} H{x+w}" fill="none" stroke="{stroke}" stroke-width="{sw}"/>')

def lines(x, y, w, n, gap=7, color=LINE, sw=3, last=.6):
    return ''.join(f'<path d="M{x} {y+i*gap} h{w*(last if i == n-1 else 1):.1f}" stroke="{color}" stroke-width="{sw}" stroke-linecap="round"/>' for i in range(n))

def picture(x, y, w, h, fill=TINT, stroke=BRICK):
    return (f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="3" fill="{fill}" stroke="{stroke}" stroke-width="1"/>'
            f'<path d="M{x+3} {y+h-3} L{x+w*.35} {y+h*.45} L{x+w*.55} {y+h*.7} L{x+w*.72} {y+h*.5} L{x+w-3} {y+h-3} Z" fill="{stroke}" opacity=".55"/>'
            f'<circle cx="{x+w*.78}" cy="{y+h*.28}" r="{min(w,h)*.09:.1f}" fill="{stroke}" opacity=".55"/>')

def arrow(x1, y1, x2, y2, color=INK2):
    import math
    a = math.atan2(y2 - y1, x2 - x1); L = 6
    p1 = (x2 - L*math.cos(a-.5), y2 - L*math.sin(a-.5)); p2 = (x2 - L*math.cos(a+.5), y2 - L*math.sin(a+.5))
    return f'<path d="M{x1} {y1} L{x2} {y2} M{p1[0]:.1f} {p1[1]:.1f} L{x2} {y2} L{p2[0]:.1f} {p2[1]:.1f}" fill="none" stroke="{color}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>'

def tick(x, y, color='var(--good,#2E7D4F)', r=10):
    k = r / 10
    return f'<circle cx="{x}" cy="{y}" r="{r}" fill="{color}"/><path d="M{x-4.5*k:.1f} {y} l{3*k:.1f} {3*k:.1f} l{6*k:.1f} {-6.5*k:.1f}" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>'

def cross(x, y, r=10):
    k = r / 10
    return f'<circle cx="{x}" cy="{y}" r="{r}" fill="{BRICK}"/><path d="M{x-4*k:.1f} {y-4*k:.1f} l{8*k:.1f} {8*k:.1f} M{x+4*k:.1f} {y-4*k:.1f} l{-8*k:.1f} {8*k:.1f}" stroke="#fff" stroke-width="2" stroke-linecap="round"/>'

def lock(x, y, s=1, color=BRICK):
    return (f'<g transform="translate({x} {y}) scale({s})"><path d="M-7 -2 v-5 a7 7 0 0 1 14 0 v5" fill="none" stroke="{color}" stroke-width="2.4"/>'
            f'<rect x="-10" y="-2" width="20" height="15" rx="3" fill="{color}"/><circle cx="0" cy="5" r="2.2" fill="{ON}"/></g>')

def steps(items):
    """A row of numbered steps, one or two words each: the whole tool at a glance."""
    n = len(items); slot = W / n; h = 74
    b = []
    for i, s in enumerate(items):
        cx = slot * i + slot / 2
        last = i == n - 1
        b.append(f'<circle cx="{cx:.1f}" cy="22" r="15" fill="{BRICK if last else CARD}" stroke="{BRICK}" stroke-width="1.5"/>')
        b.append(text(cx, 27, str(i+1), 13, ON if last else BRICK, weight=700))
        for k, part in enumerate(s.split('\n')):
            b.append(text(cx, 55 + k*14, part, 12, INK, weight=500))
        if not last: b.append(arrow(cx + 20, 22, cx + slot - 20, 22))
    return svg(h, ''.join(b), ' → '.join(s.replace('\n', ' ') for s in items))

def device():
    """The closing line: on your device, nothing uploaded (the website's articles)."""
    b = (f'<rect x="96" y="6" width="44" height="30" rx="4" fill="none" stroke="{INK2}" stroke-width="1.6"/><path d="M88 40 h60" stroke="{INK2}" stroke-width="1.8" stroke-linecap="round"/>'
         f'<rect x="156" y="6" width="20" height="34" rx="4" fill="none" stroke="{INK2}" stroke-width="1.6"/>' + lock(204, 22, .9)
         + f'<path d="M234 30 v-16 M227 20 l7 -7 l7 7" fill="none" stroke="{INK2}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M224 8 L246 34" stroke="{BRICK}" stroke-width="2" stroke-linecap="round"/>')
    return svg(48, b, 'Runs on your device. Nothing is uploaded.')
