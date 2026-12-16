"""The small card PDFBrick's setup shows instead of a wizard (the idea comes from Topogram's setup): the logo, the
name, the version, one line saying what is happening and one saying it takes a while (no bar: a picture of a bar never
moves, and looks stuck). One 24-bit BMP per screen scale (100, 125, 150,
200 %), as Windows' STATIC control shows them; the setup rounds the corners with a window region.

    python3 src-tauri/windows/make_card.py OUTDIR VERSION [--png]

Drawn at three times the size and shrunk, so edges are soft. Colours are the app's own (light theme).
"""
import os
import sys

from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
FONTS = os.path.join(HERE, "fonts")
ICON = os.path.join(HERE, "..", "icons", "icon.png")
W, H = 440, 150
SURFACE, LINE, TEXT, TEXT2, TRACK = "#FFFFFF", "#D5DAE1", "#16181D", "#3F4652", "#EEF1F5"
CARDS = {"install": ("Installing PDFBrick on this PC…", "This can take a minute. It closes by itself."), "remove": ("Removing PDFBrick from this PC…", "This can take a moment. It closes by itself.")}


def card(k, version, line, wait):
    S = 3
    w, h = int(W * k), int(H * k)
    u = k * S
    im = Image.new("RGB", (w * S, h * S), SURFACE)
    d = ImageDraw.Draw(im)

    def font(name, px):
        return ImageFont.truetype(os.path.join(FONTS, name), int(px * u))
    # a hairline round the edge: the window region cuts the corners, this keeps the card's outline on white pages
    d.rounded_rectangle((0, 0, w * S - 1, h * S - 1), radius=14 * u, outline=LINE, width=max(1, int(1 * u)))
    logo = Image.open(ICON).convert("RGBA").resize((int(48 * u), int(48 * u)), Image.LANCZOS)
    im.paste(logo, (int(28 * u), int(26 * u)), logo)
    d.text((90 * u, 26 * u), "PDFBrick", font=font("Inter-Bold.ttf", 21), fill=TEXT)
    f = font("Inter-SemiBold.ttf", 11)
    tw = d.textlength(version, font=f)
    d.rounded_rectangle((90 * u, 56 * u, 90 * u + tw + 18 * u, 74 * u), radius=9 * u, fill=TRACK)
    d.text((99 * u, 58.5 * u), version, font=f, fill=TEXT2)
    d.text((28 * u, 92 * u), line, font=font("Inter-Medium.ttf", 13.5), fill=TEXT)
    d.text((28 * u, 114 * u), wait, font=font("Inter-Medium.ttf", 12), fill=TEXT2)
    return im.resize((w, h), Image.LANCZOS)


def main(out, version, png=False):
    os.makedirs(out, exist_ok=True)
    for name, (line, wait) in CARDS.items():
        for pct in (100, 125, 150, 200):
            im = card(pct / 100.0, version, line, wait)
            im.save(os.path.join(out, f"{name}{pct}.{'png' if png else 'bmp'}"))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2], "--png" in sys.argv)
