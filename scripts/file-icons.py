"""Draws PDFBrick's file icons (UI redesign 1.1): one family with the logo. A white page with the logo's folded corner
and faint brick lines, and a coloured band with the kind's letters. Below 24 px the letters and bricks drop out and the
band's colour alone tells the kinds apart, as a 16 px icon cannot hold letters.

Writes src-tauri/icons/files/<kind>.ico (Explorer, through the installer's filetypes folder) and
src-tauri/icons/files/<kind>.png (256 px: the window's taskbar icon while that kind of file is open).

Run: python3 scripts/file-icons.py   (needs Pillow and the Inter font; the font only draws, it is not shipped)
"""
import os
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'src-tauri', 'icons', 'files')
FONT = os.environ.get('INTER_FONT', '/usr/share/fonts/opentype/inter/Inter-ExtraBold.otf')
if not os.path.exists(FONT):
    raise SystemExit(f'{FONT} is not there: get Inter from https://rsms.me/inter and set INTER_FONT to its Inter-ExtraBold file')

KINDS = {
    'pdf': ('PDF', '#A6321F'), 'docx': ('DOC', '#2457C5'), 'xlsx': ('XLS', '#1E7A4C'), 'pptx': ('PPT', '#C2571A'),
    'csv': ('CSV', '#0F7B74'), 'txt': ('TXT', '#474A52'), 'md': ('MD', '#474A52'), 'html': ('HTML', '#6B47D6'),
    'db': ('DB', '#3F5878'), 'brick': ('BRICK', '#A6321F'),
}
SIZES = [16, 20, 24, 32, 40, 48, 64, 96, 128, 256]
S = 1024  # drawn at 1024 and scaled down


def rgb(h):
    return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))


def mix(c, a):
    """The colour c laid at opacity a over white."""
    return tuple(round(255 + (x - 255) * a) for x in c)


def draw(kind, small):
    label, hexc = KINDS[kind]
    c = rgb(hexc)
    im = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    page = [(232, 64), (664, 64), (824, 224), (824, 960), (232, 960)]
    d.polygon(page, fill=(255, 255, 255, 255), outline=(185, 187, 193, 255), width=48 if small else 24)
    d.polygon([(664, 64), (664, 224), (824, 224)], fill=mix(c, .28) + (255,))
    d.line([(664, 64), (824, 224)], fill=(185, 187, 193, 255), width=48 if small else 24)
    if not small:
        lc = mix(c, .30) + (255,)
        for y in (300, 410):
            d.line([(300, y), (756, y)], fill=lc, width=22)
        for x, y0, y1 in ((528, 300, 410), (412, 190, 300), (644, 300, 410)):
            d.line([(x, y0), (x, y1)], fill=lc, width=22)
    d.rounded_rectangle([152, 560, 872, 850], radius=52, fill=c + (255,))
    if not small:
        size = {2: 230, 3: 205, 4: 175}.get(len(label), 150)
        f = ImageFont.truetype(FONT, size)
        box = d.textbbox((0, 0), label, font=f)
        w, h = box[2] - box[0], box[3] - box[1]
        d.text((512 - w / 2 - box[0], 705 - h / 2 - box[1]), label, font=f, fill=(255, 255, 255, 255))
    return im


def main():
    os.makedirs(OUT, exist_ok=True)
    for kind in KINDS:
        big, small = draw(kind, False), draw(kind, True)
        frames = [(small if s <= 24 else big).resize((s, s), Image.LANCZOS) for s in SIZES]
        frames[-1].save(os.path.join(OUT, f'{kind}.ico'), sizes=[(s, s) for s in SIZES], append_images=frames[:-1])
        frames[-1].save(os.path.join(OUT, f'{kind}.png'))
    print('wrote', len(KINDS), 'icons to', OUT)


if __name__ == '__main__':
    main()
