"""The small card PDFBrick's setup shows instead of a wizard (the idea comes from Topogram's setup): the logo, the
name, the version and the steps, the done ones ticked (no bar: the setup cannot tell how far a step is). One 24-bit BMP
per step and screen scale (100, 125, 150, 200 %), as Windows' STATIC control shows them; the setup rounds the corners with a window region.

    python3 src-tauri/windows/make_card.py OUTDIR VERSION [--png]

Drawn at three times the size and shrunk, so edges are soft. Colours are the app's own (light theme).
"""
import os
import sys

from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
FONTS = os.path.join(HERE, "fonts")
ICON = os.path.join(HERE, "..", "icons", "icon.png")
W, H = 440, 200
SURFACE, LINE, TEXT, TEXT2, TRACK = "#FFFFFF", "#D5DAE1", "#16181D", "#3F4652", "#EEF1F5"
BRICK = "#A52F20"
# the steps the setup really goes through, in its order: PDFBRICK_CARD_STEP n in installer.nsi starts step n (1 shows first)
CARDS = {
    "install": (("Checking this PC", "Copying PDFBrick", "Copying the offline files for Ask", "Adding shortcuts and file types"), "PDFBrick opens by itself when this is done."),
    "remove": (("Checking PDFBrick is closed", "Removing the program", "Removing shortcuts"), "Your own files stay where they are."),
}


def card(k, version, steps, step, foot):
    S = 3
    w, h = int(W * k), int(H * k)
    u = k * S
    im = Image.new("RGB", (w * S, h * S), SURFACE)
    d = ImageDraw.Draw(im)

    def font(name, px):
        return ImageFont.truetype(os.path.join(FONTS, name), int(px * u))
    # a hairline round the edge: the window region cuts the corners, this keeps the card's outline on white pages
    d.rounded_rectangle((0, 0, w * S - 1, h * S - 1), radius=14 * u, outline=LINE, width=max(1, int(1 * u)))
    # large, so the leaf and the bricks in it can be seen
    logo = Image.open(ICON).convert("RGBA").resize((int(116 * u), int(116 * u)), Image.LANCZOS)
    im.paste(logo, (int(20 * u), int(22 * u)), logo)
    x = 156
    name = font("Inter-Bold.ttf", 25)
    d.text((x * u, 16 * u), "PDFBrick", font=name, fill=TEXT)
    f = font("Inter-SemiBold.ttf", 11.5)
    left = x * u + d.textlength("PDFBrick", font=name) + 11 * u
    tw = d.textlength(version, font=f)
    d.rounded_rectangle((left, 22 * u, left + tw + 16 * u, 41 * u), radius=9.5 * u, fill=TRACK)
    d.text((left + 8 * u, 24.5 * u), version, font=f, fill=TEXT2)
    top = 60
    for i, words in enumerate(steps, 1):
        cy = top + (i - 1) * 24 + 8
        box = ((x + 1) * u, (cy - 7) * u, (x + 15) * u, (cy + 7) * u)
        if i < step:
            # done: a filled circle with a tick
            d.ellipse(box, fill=TEXT2)
            d.line(((x + 4.6) * u, cy * u, (x + 7) * u, (cy + 2.6) * u, (x + 11.4) * u, (cy - 2.6) * u), fill=SURFACE, width=int(1.7 * u), joint="curve")
        elif i == step:
            # this one: a ring with a dot, in the logo's red
            d.ellipse(box, outline=BRICK, width=int(1.8 * u))
            d.ellipse(((x + 5) * u, (cy - 3) * u, (x + 11) * u, (cy + 3) * u), fill=BRICK)
        else:
            d.ellipse(box, outline=LINE, width=int(1.6 * u))
        d.text(((x + 23) * u, cy * u), words + ("…" if i == step else ""), font=font("Inter-SemiBold.ttf" if i == step else "Inter-Medium.ttf", 13.5), fill=TEXT if i == step else TEXT2, anchor="lm")
    d.text((20 * u, (H - 22) * u), foot, font=font("Inter-Medium.ttf", 12), fill=TEXT2, anchor="lm")
    return im.resize((w, h), Image.LANCZOS)


def main(out, version, png=False):
    os.makedirs(out, exist_ok=True)
    for name, (steps, foot) in CARDS.items():
        for step in range(1, len(steps) + 1):
            for pct in (100, 125, 150, 200):
                im = card(pct / 100.0, version, steps, step, foot)
                im.save(os.path.join(out, f"{name}{step}-{pct}.{'png' if png else 'bmp'}"))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2], "--png" in sys.argv)
