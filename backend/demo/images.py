"""Draws simple product pictures for the demo wardrobe.

Every picture exists twice: a "phone photo" (item lying on a warm, slightly textured surface, a bit
rotated, uneven light) and a "studio shot" (clean background, centred, soft shadow) standing in for
the AI-staged image. Shapes are flat but shaded, so a grid of them reads like a real wardrobe.
"""
from __future__ import annotations

import math
import random
from io import BytesIO

from PIL import Image, ImageChops, ImageDraw, ImageFilter

W, H = 900, 1100
SS = 2  # supersampling for smooth edges

COLORS = {
    "schwarz": (32, 32, 34), "weiß": (240, 238, 233), "weiss": (240, 238, 233), "offwhite": (236, 230, 216),
    "creme": (232, 222, 200), "ecru": (226, 216, 194), "beige": (212, 194, 164), "sand": (204, 186, 152),
    "camel": (184, 140, 92), "cognac": (150, 88, 48), "braun": (104, 72, 50), "dunkelbraun": (72, 50, 36),
    "grau": (140, 140, 142), "hellgrau": (196, 196, 196), "grau meliert": (160, 160, 160), "anthrazit": (64, 66, 70),
    "navy": (34, 44, 74), "dunkelblau": (36, 52, 92), "blau": (60, 96, 160), "hellblau": (158, 190, 220),
    "indigo": (48, 62, 104), "denim": (74, 100, 140), "light denim": (128, 156, 190),
    "olive": (100, 104, 62), "khaki": (150, 140, 100), "salbei": (150, 166, 138), "flaschengrün": (34, 72, 54),
    "grün": (60, 120, 80), "bordeaux": (104, 32, 44), "rot": (176, 46, 46), "rost": (164, 82, 46),
    "senf": (200, 154, 52), "gelb": (226, 196, 80), "orange": (220, 120, 50), "rosa": (226, 170, 170),
    "lila": (110, 80, 130), "silber": (196, 198, 202), "gold": (206, 170, 92), "roségold": (206, 150, 128),
}


def rgb(name: str) -> tuple[int, int, int]:
    key = (name or "").lower().split("/")[0].strip()
    if key in COLORS:
        return COLORS[key]
    for color, value in COLORS.items():
        if color in key:
            return value
    return (150, 140, 130)


def shade(color, factor: float):
    return tuple(max(0, min(255, int(c * factor))) for c in color)


def mix(a, b, t: float):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


class Canvas:
    """A transparent layer in normalised coordinates (0..1), drawn at SS times the size."""

    def __init__(self):
        self.img = Image.new("RGBA", (W * SS, H * SS), (0, 0, 0, 0))
        self.d = ImageDraw.Draw(self.img)

    def p(self, pts):
        return [(x * W * SS, y * H * SS) for x, y in pts]

    def poly(self, pts, fill, outline=None, width=0):
        self.d.polygon(self.p(pts), fill=fill, outline=outline, width=width * SS)

    def line(self, pts, fill, width=2):
        self.d.line(self.p(pts), fill=fill, width=max(1, int(width * SS)), joint="curve")

    def ellipse(self, box, fill=None, outline=None, width=0):
        (x0, y0), (x1, y1) = self.p([box[:2], box[2:]])
        self.d.ellipse([x0, y0, x1, y1], fill=fill, outline=outline, width=width * SS)

    def rect(self, box, fill=None, outline=None, width=0, radius=0):
        (x0, y0), (x1, y1) = self.p([box[:2], box[2:]])
        self.d.rounded_rectangle([x0, y0, x1, y1], radius=radius * SS, fill=fill, outline=outline, width=width * SS)

    def light(self, strength=0.22):
        """Soft light from the top left over everything drawn so far."""
        alpha = self.img.split()[3]
        grad = Image.linear_gradient("L").rotate(-35, expand=False).resize(self.img.size)
        white = Image.new("RGBA", self.img.size, (255, 255, 255, 0))
        white.putalpha(ImageChops.multiply(grad.point(lambda v: int((255 - v) * strength)), alpha))
        dark = Image.new("RGBA", self.img.size, (0, 0, 0, 0))
        dark.putalpha(ImageChops.multiply(grad.point(lambda v: int(v * strength * 0.9)), alpha))
        self.img = Image.alpha_composite(Image.alpha_composite(self.img, white), dark)
        self.d = ImageDraw.Draw(self.img)


# ── Garments ─────────────────────────────────────────────────────────────

def _top(c: Canvas, col, long_sleeves: bool, body_len=0.74, fitted=False):
    s = 0.06 if fitted else 0.0
    sleeve = [(0.3, 0.24), (0.08, 0.36), (0.14, 0.47), (0.27, 0.41)] if not long_sleeves else \
        [(0.3, 0.24), (0.1, 0.5), (0.08, 0.72), (0.17, 0.74), (0.27, 0.46)]
    body = [(0.3, 0.24), (0.42, 0.2), (0.58, 0.2), (0.7, 0.24), (0.73 - s, body_len), (0.27 + s, body_len)]
    c.poly([(1 - x, y) for x, y in sleeve], shade(col, 0.93))
    c.poly(sleeve, shade(col, 0.93))
    c.poly(body, col)


def tshirt(c, col, **_):
    _top(c, col, False)
    c.ellipse((0.42, 0.17, 0.58, 0.26), fill=shade(col, 0.72))
    c.ellipse((0.435, 0.165, 0.565, 0.235), fill=(0, 0, 0, 0))
    c.line([(0.42, 0.205), (0.5, 0.255), (0.58, 0.205)], shade(col, 0.8), 3)


def longsleeve(c, col, **_):
    _top(c, col, True)
    c.ellipse((0.43, 0.17, 0.57, 0.25), fill=shade(col, 0.75))
    c.ellipse((0.445, 0.165, 0.555, 0.225), fill=(0, 0, 0, 0))


def shirt(c, col, accent=None, **_):
    _top(c, col, True, fitted=True)
    c.line([(0.5, 0.24), (0.5, 0.74)], shade(col, 0.82), 3)
    for i in range(6):
        c.ellipse((0.492, 0.29 + i * 0.075, 0.508, 0.302 + i * 0.075), fill=shade(col, 0.7))
    c.poly([(0.42, 0.2), (0.5, 0.27), (0.45, 0.31), (0.4, 0.22)], shade(col, 1.05))
    c.poly([(0.58, 0.2), (0.5, 0.27), (0.55, 0.31), (0.6, 0.22)], shade(col, 1.05))
    c.rect((0.08, 0.7, 0.17, 0.745), fill=shade(col, 0.88))
    c.rect((0.83, 0.7, 0.92, 0.745), fill=shade(col, 0.88))
    if accent == "stripes":
        for i in range(14):
            x = 0.29 + i * 0.031
            c.line([(x, 0.25), (x, 0.73)], shade(col, 0.72), 2)


def polo(c, col, **_):
    tshirt(c, col)
    c.poly([(0.42, 0.2), (0.5, 0.25), (0.46, 0.29), (0.4, 0.22)], shade(col, 1.06))
    c.poly([(0.58, 0.2), (0.5, 0.25), (0.54, 0.29), (0.6, 0.22)], shade(col, 1.06))
    c.rect((0.485, 0.25, 0.515, 0.36), fill=shade(col, 0.9))
    for i in range(3):
        c.ellipse((0.492, 0.265 + i * 0.03, 0.508, 0.277 + i * 0.03), fill=(236, 232, 224))


def knit(c, col, turtleneck=False, **_):
    _top(c, col, True)
    for x0, x1 in ((0.27, 0.73),):
        c.rect((x0, 0.7, x1, 0.75), fill=shade(col, 0.86))
    c.rect((0.08, 0.69, 0.18, 0.74), fill=shade(col, 0.86))
    c.rect((0.82, 0.69, 0.92, 0.74), fill=shade(col, 0.86))
    for i in range(10):
        x = 0.31 + i * 0.042
        c.line([(x, 0.27), (x, 0.69)], shade(col, 0.9), 2)
    if turtleneck:
        c.rect((0.42, 0.11, 0.58, 0.24), fill=shade(col, 0.95), radius=6)
        for i in range(5):
            c.line([(0.44 + i * 0.03, 0.12), (0.44 + i * 0.03, 0.23)], shade(col, 0.84), 2)
    else:
        c.ellipse((0.42, 0.17, 0.58, 0.27), fill=shade(col, 0.82))
        c.ellipse((0.44, 0.165, 0.56, 0.235), fill=(0, 0, 0, 0))


def hoodie(c, col, **_):
    knit(c, col)
    c.poly([(0.38, 0.24), (0.36, 0.1), (0.5, 0.05), (0.64, 0.1), (0.62, 0.24), (0.5, 0.3)], shade(col, 0.9))
    c.poly([(0.42, 0.22), (0.43, 0.12), (0.5, 0.09), (0.57, 0.12), (0.58, 0.22), (0.5, 0.27)], shade(col, 0.62))
    c.poly([(0.36, 0.5), (0.64, 0.5), (0.68, 0.66), (0.32, 0.66)], shade(col, 0.92))
    c.line([(0.47, 0.27), (0.46, 0.4)], (236, 232, 224), 3)
    c.line([(0.53, 0.27), (0.54, 0.4)], (236, 232, 224), 3)


def cardigan(c, col, **_):
    knit(c, col)
    c.poly([(0.44, 0.2), (0.5, 0.42), (0.56, 0.2)], (0, 0, 0, 0))
    c.line([(0.5, 0.42), (0.5, 0.75)], shade(col, 0.7), 3)
    for i in range(5):
        c.ellipse((0.51, 0.45 + i * 0.06, 0.53, 0.465 + i * 0.06), fill=shade(col, 0.55))


def jacket(c, col, kind="jacket", **_):
    long = kind in ("coat", "trench", "parka")
    body_len = 0.9 if long else 0.74
    _top(c, col, True, body_len=body_len)
    c.line([(0.5, 0.24), (0.5, body_len)], shade(col, 0.6), 3)
    if kind in ("blazer", "coat", "trench"):
        c.poly([(0.42, 0.2), (0.5, 0.48), (0.46, 0.5), (0.37, 0.3), (0.4, 0.22)], shade(col, 0.88))
        c.poly([(0.58, 0.2), (0.5, 0.48), (0.54, 0.5), (0.63, 0.3), (0.6, 0.22)], shade(col, 0.88))
        c.poly([(0.43, 0.2), (0.5, 0.44), (0.57, 0.2)], (238, 234, 226) if kind == "blazer" else shade(col, 0.7))
        for i in range(2 if kind == "blazer" else 4):
            c.ellipse((0.51, 0.53 + i * 0.07, 0.53, 0.545 + i * 0.07), fill=shade(col, 0.45))
        c.line([(0.32, 0.6), (0.43, 0.6)], shade(col, 0.75), 3)
        c.line([(0.57, 0.6), (0.68, 0.6)], shade(col, 0.75), 3)
    if kind == "trench":
        c.rect((0.27, 0.56, 0.73, 0.59), fill=shade(col, 0.85))
    if kind == "denim":
        for y in (0.36,):
            c.line([(0.3, y), (0.7, y)], (210, 160, 80), 2)
        c.rect((0.33, 0.4, 0.43, 0.48), outline=(210, 160, 80), width=2)
        c.rect((0.57, 0.4, 0.67, 0.48), outline=(210, 160, 80), width=2)
        c.rect((0.27, 0.68, 0.73, 0.74), fill=shade(col, 0.9))
    if kind in ("bomber", "jacket"):
        c.rect((0.27, 0.68, 0.73, 0.75), fill=shade(col, 0.75))
        c.rect((0.42, 0.18, 0.58, 0.23), fill=shade(col, 0.75), radius=8)
        c.rect((0.3, 0.5, 0.36, 0.6), fill=shade(col, 0.85))
        c.rect((0.64, 0.5, 0.7, 0.6), fill=shade(col, 0.85))
    if kind == "parka":
        c.poly([(0.38, 0.24), (0.36, 0.1), (0.5, 0.06), (0.64, 0.1), (0.62, 0.24)], shade(col, 0.85))
        c.ellipse((0.36, 0.06, 0.64, 0.17), outline=(214, 204, 186), width=6)
        for x in (0.3, 0.6):
            c.rect((x, 0.55, x + 0.1, 0.68), fill=shade(col, 0.9))
    if kind == "leather":
        c.poly([(0.42, 0.2), (0.33, 0.32), (0.4, 0.36), (0.5, 0.24)], shade(col, 1.25))
        c.poly([(0.58, 0.2), (0.67, 0.32), (0.6, 0.36), (0.5, 0.24)], shade(col, 1.25))
        c.line([(0.55, 0.28), (0.46, 0.74)], (190, 190, 196), 3)


def pants(c, col, kind="chino", **_):
    c.poly([(0.32, 0.1), (0.68, 0.1), (0.72, 0.92), (0.54, 0.92), (0.5, 0.34), (0.46, 0.92), (0.28, 0.92)], col)
    c.rect((0.32, 0.1, 0.68, 0.15), fill=shade(col, 0.85))
    c.line([(0.5, 0.15), (0.5, 0.3)], shade(col, 0.7), 2)
    c.line([(0.36, 0.17), (0.41, 0.26)], shade(col, 0.75), 2)
    c.line([(0.64, 0.17), (0.59, 0.26)], shade(col, 0.75), 2)
    if kind == "jeans":
        for pts in ([(0.36, 0.17), (0.41, 0.26)], [(0.64, 0.17), (0.59, 0.26)], [(0.5, 0.15), (0.5, 0.3)]):
            c.line(pts, (206, 156, 76), 2)
        c.line([(0.315, 0.155), (0.685, 0.155)], (206, 156, 76), 2)
        c.ellipse((0.49, 0.115, 0.51, 0.135), fill=(190, 160, 110))
    if kind == "jogger":
        c.rect((0.28, 0.87, 0.46, 0.92), fill=shade(col, 0.85))
        c.rect((0.54, 0.87, 0.72, 0.92), fill=shade(col, 0.85))
        c.line([(0.46, 0.11), (0.44, 0.22)], (236, 232, 224), 2)
        c.line([(0.54, 0.11), (0.56, 0.22)], (236, 232, 224), 2)
    if kind == "cargo":
        c.rect((0.29, 0.45, 0.39, 0.58), fill=shade(col, 0.9), outline=shade(col, 0.75), width=2)
        c.rect((0.61, 0.45, 0.71, 0.58), fill=shade(col, 0.9), outline=shade(col, 0.75), width=2)
    if kind == "dress":
        c.line([(0.38, 0.35), (0.37, 0.92)], shade(col, 0.8), 2)
        c.line([(0.62, 0.35), (0.63, 0.92)], shade(col, 0.8), 2)


def shorts(c, col, **_):
    c.poly([(0.3, 0.3), (0.7, 0.3), (0.75, 0.66), (0.53, 0.68), (0.5, 0.5), (0.47, 0.68), (0.25, 0.66)], col)
    c.rect((0.3, 0.3, 0.7, 0.35), fill=shade(col, 0.85))


def sneaker(c, col, kind="sneaker", sole=(240, 238, 232), **_):
    if kind == "chelsea":
        c.poly([(0.3, 0.24), (0.52, 0.24), (0.55, 0.56), (0.8, 0.62), (0.86, 0.7), (0.84, 0.76), (0.22, 0.76), (0.24, 0.5)], col)
        c.poly([(0.36, 0.26), (0.48, 0.26), (0.5, 0.5), (0.38, 0.5)], shade(col, 0.6))
        c.rect((0.2, 0.75, 0.86, 0.8), fill=shade(col, 0.4), radius=6)
        c.rect((0.22, 0.75, 0.32, 0.8), fill=shade(col, 0.3))
        c.rect((0.29, 0.18, 0.33, 0.28), fill=shade(col, 0.55), radius=4)
        return
    if kind == "loafer":
        c.poly([(0.16, 0.6), (0.4, 0.5), (0.72, 0.52), (0.86, 0.62), (0.86, 0.72), (0.16, 0.72)], col)
        c.poly([(0.42, 0.53), (0.66, 0.53), (0.7, 0.6), (0.44, 0.6)], shade(col, 0.8))
        c.rect((0.14, 0.71, 0.87, 0.76), fill=shade(col, 0.45), radius=6)
        return
    c.poly([(0.14, 0.62), (0.2, 0.46), (0.38, 0.4), (0.52, 0.44), (0.7, 0.54), (0.86, 0.6), (0.88, 0.7), (0.14, 0.7)], col)
    c.rect((0.12, 0.68, 0.9, 0.77), fill=sole, radius=14)
    c.line([(0.12, 0.725), (0.9, 0.725)], shade(sole, 0.88), 2)
    for i in range(4):
        x = 0.44 + i * 0.05
        c.line([(x, 0.45 + i * 0.022), (x + 0.04, 0.48 + i * 0.022)], (236, 232, 224), 4)
    c.poly([(0.14, 0.62), (0.2, 0.46), (0.25, 0.45), (0.22, 0.64)], shade(col, 0.85))
    if kind == "runner":
        c.line([(0.3, 0.64), (0.45, 0.5), (0.6, 0.64)], (230, 230, 230), 5)


def cap(c, col, kind="cap", **_):
    if kind == "beanie":
        c.poly([(0.28, 0.62), (0.3, 0.4), (0.4, 0.26), (0.5, 0.23), (0.6, 0.26), (0.7, 0.4), (0.72, 0.62)], col)
        c.rect((0.26, 0.58, 0.74, 0.72), fill=shade(col, 0.88), radius=10)
        for i in range(12):
            c.line([(0.29 + i * 0.038, 0.6), (0.29 + i * 0.038, 0.7)], shade(col, 0.78), 2)
        return
    c.poly([(0.26, 0.62), (0.3, 0.4), (0.42, 0.3), (0.58, 0.3), (0.7, 0.4), (0.74, 0.62)], col)
    c.poly([(0.6, 0.6), (0.86, 0.62), (0.9, 0.68), (0.6, 0.67)], shade(col, 0.82))
    c.ellipse((0.48, 0.28, 0.52, 0.31), fill=shade(col, 0.8))


def scarf(c, col, **_):
    c.poly([(0.32, 0.12), (0.5, 0.1), (0.48, 0.86), (0.36, 0.88)], col)
    c.poly([(0.5, 0.1), (0.68, 0.12), (0.62, 0.78), (0.5, 0.8)], shade(col, 0.88))
    for i in range(7):
        c.line([(0.36 + i * 0.018, 0.88), (0.36 + i * 0.018, 0.94)], shade(col, 0.8), 3)
    for y in (0.3, 0.5, 0.7):
        c.line([(0.33, y), (0.49, y - 0.01)], shade(col, 0.7), 4)


def belt(c, col, **_):
    c.rect((0.12, 0.46, 0.8, 0.54), fill=col, radius=8)
    c.rect((0.78, 0.43, 0.88, 0.57), outline=(196, 190, 176), width=6, radius=4)
    for i in range(4):
        c.ellipse((0.6 - i * 0.05, 0.49, 0.615 - i * 0.05, 0.51), fill=shade(col, 0.5))


def tie(c, col, **_):
    c.poly([(0.46, 0.12), (0.54, 0.12), (0.52, 0.2), (0.48, 0.2)], shade(col, 0.9))
    c.poly([(0.48, 0.2), (0.52, 0.2), (0.58, 0.82), (0.5, 0.9), (0.42, 0.82)], col)
    for i in range(8):
        c.line([(0.44, 0.3 + i * 0.07), (0.56, 0.24 + i * 0.07)], shade(col, 1.3), 3)


# ── Collections ──────────────────────────────────────────────────────────

def watch(c, col, case=(200, 200, 204), strap=(40, 40, 42), bracelet=False, **_):
    if bracelet:
        for i in range(9):
            y0 = 0.06 + i * 0.03
            c.rect((0.41, y0, 0.59, y0 + 0.026), fill=shade(case, 0.95 if i % 2 else 0.85), radius=3)
            c.rect((0.41, 0.66 + i * 0.03, 0.59, 0.686 + i * 0.03), fill=shade(case, 0.95 if i % 2 else 0.85), radius=3)
    else:
        c.rect((0.42, 0.04, 0.58, 0.36), fill=strap, radius=14)
        c.rect((0.42, 0.64, 0.58, 0.96), fill=strap, radius=14)
        for y in (0.76, 0.81, 0.86):
            c.ellipse((0.49, y, 0.51, y + 0.016), fill=shade(strap, 0.5))
    c.ellipse((0.27, 0.32, 0.73, 0.68), fill=case)
    c.ellipse((0.29, 0.335, 0.71, 0.665), fill=shade(case, 0.7))
    c.ellipse((0.305, 0.348, 0.695, 0.652), fill=col)
    c.rect((0.725, 0.48, 0.755, 0.52), fill=case, radius=3)
    cx, cy, r = 0.5, 0.5, 0.17
    for k in range(12):
        a = k * math.pi / 6
        ratio = W / H
        x0, y0 = cx + math.sin(a) * r * ratio, cy - math.cos(a) * r
        x1, y1 = cx + math.sin(a) * (r - 0.025) * ratio, cy - math.cos(a) * (r - 0.025)
        c.line([(x0, y0), (x1, y1)], (236, 232, 224) if sum(col) < 380 else (40, 40, 40), 5 if k % 3 == 0 else 3)
    hand = (236, 232, 224) if sum(col) < 380 else (30, 30, 30)
    c.line([(cx, cy), (cx + 0.06, cy - 0.09)], hand, 6)
    c.line([(cx, cy), (cx - 0.11, cy - 0.03)], hand, 4)
    c.line([(cx, cy + 0.03), (cx + 0.02, cy - 0.15)], (210, 80, 50), 2)
    c.ellipse((0.49, 0.49, 0.51, 0.51), fill=hand)


def bottle(c, col, form="rect", cap_col=(30, 30, 32), **_):
    glass = (226, 232, 236, 120)
    if form == "round":
        c.ellipse((0.24, 0.32, 0.76, 0.9), fill=glass)
        c.ellipse((0.27, 0.42, 0.73, 0.88), fill=col + (200,))
    elif form == "tall":
        c.rect((0.36, 0.22, 0.64, 0.92), fill=glass, radius=10)
        c.rect((0.38, 0.34, 0.62, 0.9), fill=col + (210,), radius=8)
    else:
        c.rect((0.26, 0.34, 0.74, 0.92), fill=glass, radius=14)
        c.rect((0.29, 0.42, 0.71, 0.89), fill=col + (205,), radius=10)
    top = 0.22 if form == "tall" else 0.34
    c.rect((0.45, top - 0.04, 0.55, top + 0.01), fill=(200, 196, 188))
    c.rect((0.4, top - 0.17, 0.6, top - 0.03), fill=cap_col, radius=6)
    c.rect((0.38, 0.55, 0.62, 0.68), fill=(244, 240, 232, 235), radius=4)
    c.line([(0.41, 0.6), (0.59, 0.6)], (60, 56, 50), 3)
    c.line([(0.43, 0.635), (0.57, 0.635)], (120, 112, 100), 2)


def ring(c, col, stone=None, **_):
    c.ellipse((0.3, 0.36, 0.7, 0.76), outline=col, width=26)
    c.ellipse((0.3, 0.36, 0.7, 0.76), outline=shade(col, 1.2), width=6)
    if stone:
        c.ellipse((0.43, 0.3, 0.57, 0.42), fill=stone)


def sunglasses(c, col, **_):
    for x in (0.18, 0.54):
        c.ellipse((x, 0.42, x + 0.28, 0.6), fill=(40, 46, 50))
        c.ellipse((x, 0.42, x + 0.28, 0.6), outline=col, width=8)
    c.line([(0.46, 0.47), (0.5, 0.45), (0.54, 0.47)], col, 7)
    c.line([(0.18, 0.47), (0.08, 0.44)], col, 7)
    c.line([(0.82, 0.47), (0.92, 0.44)], col, 7)


def bag(c, col, kind="tote", **_):
    if kind == "backpack":
        c.rect((0.28, 0.22, 0.72, 0.86), fill=col, radius=40)
        c.rect((0.34, 0.56, 0.66, 0.8), fill=shade(col, 0.88), radius=20)
        c.line([(0.42, 0.22), (0.44, 0.12), (0.56, 0.12), (0.58, 0.22)], shade(col, 0.7), 8)
        return
    if kind == "wallet":
        c.rect((0.22, 0.38, 0.78, 0.66), fill=col, radius=12)
        c.line([(0.22, 0.46), (0.78, 0.46)], shade(col, 0.75), 3)
        return
    c.poly([(0.24, 0.36), (0.76, 0.36), (0.8, 0.86), (0.2, 0.86)], col)
    c.line([(0.36, 0.36), (0.4, 0.16), (0.6, 0.16), (0.64, 0.36)], shade(col, 0.7), 10)


def bracelet(c, col, **_):
    c.ellipse((0.26, 0.3, 0.74, 0.74), outline=col, width=18)
    for k in range(16):
        a = k * math.pi / 8
        x, y = 0.5 + math.cos(a) * 0.21 * H / W * 0.82, 0.52 + math.sin(a) * 0.2
        c.ellipse((x - 0.02, y - 0.016, x + 0.02, y + 0.016), fill=shade(col, 1.15))


def necklace(c, col, **_):
    c.line([(0.24, 0.16), (0.3, 0.46), (0.5, 0.62), (0.7, 0.46), (0.76, 0.16)], col, 5)
    c.ellipse((0.47, 0.6, 0.53, 0.68), fill=col)


SHAPES = {
    "tshirt": tshirt, "longsleeve": longsleeve, "shirt": shirt, "polo": polo, "knit": knit, "hoodie": hoodie,
    "cardigan": cardigan, "jacket": jacket, "pants": pants, "shorts": shorts, "shoe": sneaker, "cap": cap,
    "scarf": scarf, "belt": belt, "tie": tie, "watch": watch, "bottle": bottle, "ring": ring,
    "sunglasses": sunglasses, "bag": bag, "bracelet": bracelet, "necklace": necklace,
}


def _object(shape: str, color, **opts) -> Image.Image:
    c = Canvas()
    SHAPES[shape](c, color, **opts)
    c.light()
    return c.img.resize((W, H), Image.Resampling.LANCZOS)


def _shadow(obj: Image.Image, blur=26, offset=(0, 18), alpha=110):
    mask = obj.split()[3].point(lambda v: alpha if v > 10 else 0)
    shadow = Image.new("RGBA", obj.size, (40, 30, 20, 0))
    shadow.putalpha(mask)
    shadow = shadow.filter(ImageFilter.GaussianBlur(blur))
    canvas = Image.new("RGBA", obj.size, (0, 0, 0, 0))
    canvas.paste(shadow, offset, shadow)
    return canvas


def _jpeg(img: Image.Image, quality=86) -> bytes:
    buf = BytesIO()
    img.convert("RGB").save(buf, "JPEG", quality=quality, optimize=True)
    return buf.getvalue()


def _png(img: Image.Image) -> bytes:
    buf = BytesIO()
    img.convert("RGB").save(buf, "PNG", optimize=True)
    return buf.getvalue()


SURFACES = [(206, 186, 158), (226, 222, 214), (170, 140, 110), (218, 208, 192), (120, 116, 112)]


def phone_photo(shape: str, color, seed: int, **opts) -> bytes:
    """The item lying on a bed, floor or table: tilted, uneven light, a little grain."""
    rnd = random.Random(seed)
    base = SURFACES[seed % len(SURFACES)]
    bg = Image.new("RGB", (W, H), base)
    noise = Image.effect_noise((W // 3, H // 3), 18).resize((W, H)).convert("RGB")
    bg = Image.blend(bg, ImageChops.multiply(bg, noise.point(lambda v: 150 + v // 3)), 0.35)
    vignette = Image.radial_gradient("L").resize((W, H)).point(lambda v: int(v * 0.55))
    bg = Image.composite(Image.new("RGB", (W, H), shade(base, 0.6)), bg, vignette)
    obj = _object(shape, color, **opts).rotate(rnd.uniform(-9, 9), resample=Image.Resampling.BICUBIC)
    scale = rnd.uniform(0.86, 0.96)
    obj = obj.resize((int(W * scale), int(H * scale)), Image.Resampling.LANCZOS)
    layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    layer.paste(obj, ((W - obj.width) // 2 + rnd.randint(-30, 30), (H - obj.height) // 2 + rnd.randint(-20, 30)), obj)
    out = Image.alpha_composite(bg.convert("RGBA"), _shadow(layer, blur=14, offset=(8, 12), alpha=90))
    out = Image.alpha_composite(out, layer)
    return _jpeg(out, 82)


def studio_shot(shape: str, color, **opts) -> bytes:
    """Centred on a soft light background with a gentle floor shadow."""
    top, bottom = (246, 244, 240), (232, 228, 220)
    bg = Image.linear_gradient("L").resize((W, H))
    bg = Image.composite(Image.new("RGB", (W, H), bottom), Image.new("RGB", (W, H), top), bg).convert("RGBA")
    obj = _object(shape, color, **opts)
    obj = obj.resize((int(W * 0.84), int(H * 0.84)), Image.Resampling.LANCZOS)
    layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    layer.paste(obj, ((W - obj.width) // 2, (H - obj.height) // 2), obj)
    out = Image.alpha_composite(bg, _shadow(layer))
    out = Image.alpha_composite(out, layer)
    return _png(out)
