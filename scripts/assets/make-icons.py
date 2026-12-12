"""Generates the PWA icons. Run: python3 scripts/assets/make-icons.py"""
import math
from PIL import Image, ImageDraw

TEAL = (31, 95, 91)
GOLD = (222, 196, 140)

def star(cx, cy, r_out, r_in, points=8, rot=-math.pi / 2):
    pts = []
    for i in range(points * 2):
        r = r_out if i % 2 == 0 else r_in
        a = rot + i * math.pi / points
        pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return pts

def icon(size, padding_ratio, rounded):
    scale = 4
    s = size * scale
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if rounded:
        d.rounded_rectangle([0, 0, s - 1, s - 1], radius=int(s * 0.22), fill=TEAL)
    else:
        d.rectangle([0, 0, s, s], fill=TEAL)
    c = s / 2
    r = s * (0.5 - padding_ratio)
    d.polygon(star(c, c, r, r * 0.76), fill=GOLD)
    d.ellipse([c - r * 0.42, c - r * 0.42, c + r * 0.42, c + r * 0.42], fill=TEAL)
    d.ellipse([c - r * 0.2, c - r * 0.2, c + r * 0.2, c + r * 0.2], fill=GOLD)
    return img.resize((size, size), Image.LANCZOS)

icon(192, 0.2, True).save("public/icons/icon-192.png")
icon(512, 0.2, True).save("public/icons/icon-512.png")
icon(512, 0.3, False).save("public/icons/maskable-512.png")
icon(180, 0.2, False).convert("RGB").save("public/icons/apple-touch-icon.png")
icon(64, 0.16, True).save("public/icons/favicon-64.png")
print("icons written")
