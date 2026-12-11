"""Generate app icons: a corner of a checkers board with a red piece and a crowned white king. Run: python3 tools/make_icons.py"""
from PIL import Image, ImageDraw
import os

SS = 8
BG = (15, 18, 16, 255)
LIGHT = (239, 226, 200, 255)
DARK = (111, 150, 112, 255)
RED, RED_DEEP = (224, 73, 62, 255), (184, 52, 43, 255)
WHITE, WHITE_DEEP = (247, 241, 228, 255), (217, 205, 180, 255)
GOLD = (185, 138, 44, 255)
OUT = os.path.join(os.path.dirname(__file__), "..", "icons")


def piece(d, cx, cy, rad, face, deep):
    d.ellipse([cx - rad, cy - rad + rad * 0.12, cx + rad, cy + rad + rad * 0.12], fill=deep)  # edge
    d.ellipse([cx - rad, cy - rad, cx + rad, cy + rad], fill=face)
    r2 = rad * 0.6
    d.ellipse([cx - r2, cy - r2, cx + r2, cy + r2], outline=deep, width=max(1, int(rad * 0.1)))


def crown(d, cx, cy, s, fill):
    pts = [(-9, -3.5), (-4.8, 0.1), (0, -7), (4.8, 0.1), (9, -3.5), (7.3, 6), (-7.3, 6)]
    d.polygon([(cx + x * s, cy + y * s) for x, y in pts], fill=fill)
    d.rectangle([cx - 7.3 * s, cy + 7 * s, cx + 7.3 * s, cy + 9.2 * s], fill=fill)


def icon(size):
    px = size * SS
    img = Image.new("RGBA", (px, px), BG)
    d = ImageDraw.Draw(img)
    n = 3
    step = px / n
    for r in range(n):
        for c in range(n):
            d.rectangle([c * step, r * step, (c + 1) * step, (r + 1) * step], fill=DARK if (r + c) % 2 else LIGHT)
    rad = step * 0.38
    piece(d, step * 1.5, step * 0.5, rad, WHITE, WHITE_DEEP)
    crown(d, step * 1.5, step * 0.5 - rad * 0.08, rad * 0.045, GOLD)
    piece(d, step * 0.5, step * 1.5, rad, RED, RED_DEEP)
    piece(d, step * 2.5, step * 1.5, rad, RED, RED_DEEP)
    piece(d, step * 1.5, step * 2.5, rad, WHITE, WHITE_DEEP)
    return img.resize((size, size), Image.LANCZOS)


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    for s in (180, 192, 512):
        p = os.path.join(OUT, f"icon-{s}.png")
        icon(s).save(p, "PNG", optimize=True)
        print("wrote", p)
