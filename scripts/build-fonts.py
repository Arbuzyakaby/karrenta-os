#!/usr/bin/env python3
"""KarrentaOS 6.3 Type Foundry — builds the 3 custom KarrentaOS font families:
  1. Karrenta Sans    (Regular 400, Bold 700) — geometric-humanist UI sans
  2. Karrenta Display (Regular 400, Bold 700) — wide superellipse display sans
  3. Karrenta Mono    (Regular 400, Bold 700) — 600-em technical monospace

Full glyph coverage for all 7 KarrentaOS languages:
  RU, EN, BE (Ўў Іі), UK (Єє Іі Її Ґґ), ES (ÁÉÍÓÚÜÑáéíóúüñ¿¡),
  TT (Әә Өө Үү Җҗ Ңң Һһ), PL (Ąą Ćć Ęę Łł Ńń Óó Śś Źź Żż)
plus digits, punctuation, currency, arrows, and UI symbols.
"""

from __future__ import annotations
import math
import os
from pathlib import Path
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen

UPM = 1000
ASCENDER = 820
DESCENDER = -210
CAP_H = 700
X_H = 515

OUT_DIR = Path(__file__).resolve().parent.parent / "web" / "assets" / "fonts"


def _dist(a, b):
    return math.hypot(b[0] - a[0], b[1] - a[1])


def _norm(dx, dy):
    d = math.hypot(dx, dy)
    return (dx / d, dy / d) if d > 1e-6 else (0.0, 1.0)


def _signed_area(pts):
    s = 0.0
    n = len(pts)
    for i in range(n):
        x1, y1 = pts[i]
        x2, y2 = pts[(i + 1) % n]
        s += x1 * y2 - x2 * y1
    return s * 0.5


def _ensure_winding(pts, clockwise=True):
    # TrueType outer contours = clockwise (negative signed area in Y-up).
    area = _signed_area(pts)
    if clockwise and area > 0:
        return list(reversed(pts))
    if not clockwise and area < 0:
        return list(reversed(pts))
    return pts


def _clean_poly(pts, min_dist=1.2):
    out = []
    for p in pts:
        rp = (int(round(p[0])), int(round(p[1])))
        if not out or _dist(out[-1], rp) >= min_dist:
            out.append(rp)
    if len(out) > 2 and _dist(out[0], out[-1]) < min_dist:
        out.pop()
    return out


class ShapeCanvas:
    """Collects clockwise outer contours and CCW counter contours for a glyph."""

    def __init__(self, stroke=78.0, sq_n=2.15, x_scale=1.0, cap_h=CAP_H, x_h=X_H, mono_w=0):
        self.contours: list[list[tuple[int, int]]] = []
        self.stroke = stroke
        self.sq_n = sq_n
        self.x_scale = x_scale
        self.cap_h = cap_h
        self.x_h = x_h
        self.mono_w = mono_w

    def add_poly(self, pts, clockwise=True):
        c = _clean_poly(pts)
        if len(c) >= 3:
            self.contours.append(_ensure_winding(c, clockwise))

    def rect(self, x0, y0, x1, y1, clockwise=True):
        if x1 < x0:
            x0, x1 = x1, x0
        if y1 < y0:
            y0, y1 = y1, y0
        self.add_poly([(x0, y0), (x0, y1), (x1, y1), (x1, y0)], clockwise)

    def superellipse(self, cx, cy, rx, ry, n=None, steps=36, clockwise=True):
        if n is None:
            n = self.sq_n
        exp = 2.0 / n
        pts = []
        for i in range(steps):
            t = 2.0 * math.pi * i / steps
            ct, st = math.cos(t), math.sin(t)
            x = cx + rx * (abs(ct) ** exp) * (1 if ct >= 0 else -1)
            y = cy + ry * (abs(st) ** exp) * (1 if st >= 0 else -1)
            pts.append((x, y))
        self.add_poly(pts, clockwise)

    def ring(self, cx, cy, rx, ry, stroke=None, n=None, steps=36):
        sw = stroke if stroke is not None else self.stroke
        sw_h = sw * 0.92
        self.superellipse(cx, cy, rx, ry, n=n, steps=steps, clockwise=True)
        irx = max(8.0, rx - sw)
        iry = max(8.0, ry - sw_h)
        self.superellipse(cx, cy, irx, iry, n=n, steps=steps, clockwise=False)

    def stroke_poly(self, pts, width=None, closed=False):
        if len(pts) < 2:
            return
        hw = (width if width is not None else self.stroke) * 0.5
        # Remove consecutive duplicates
        clean = [pts[0]]
        for p in pts[1:]:
            if _dist(clean[-1], p) > 0.5:
                clean.append(p)
        if len(clean) < 2:
            return
        if closed:
            # Build outer & inner offset loops
            n = len(clean)
            left, right = [], []
            for i in range(n):
                p0 = clean[(i - 1) % n]
                p1 = clean[i]
                p2 = clean[(i + 1) % n]
                t1 = _norm(p1[0] - p0[0], p1[1] - p0[1])
                t2 = _norm(p2[0] - p1[0], p2[1] - p1[1])
                n1 = (-t1[1], t1[0])
                n2 = (-t2[1], t2[0])
                bx, by = n1[0] + n2[0], n1[1] + n2[1]
                bl = math.hypot(bx, by)
                if bl < 1e-4:
                    nx, ny = n1
                    scale = hw
                else:
                    nx, ny = bx / bl, by / bl
                    dot = max(0.45, nx * n1[0] + ny * n1[1])
                    scale = min(hw * 1.6, hw / dot)
                left.append((p1[0] + nx * scale, p1[1] + ny * scale))
                right.append((p1[0] - nx * scale, p1[1] - ny * scale))
            if abs(_signed_area(left)) >= abs(_signed_area(right)):
                self.add_poly(left, clockwise=True)
                self.add_poly(right, clockwise=False)
            else:
                self.add_poly(right, clockwise=True)
                self.add_poly(left, clockwise=False)
            return

        left, right = [], []
        n = len(clean)
        for i in range(n):
            if i == 0:
                t = _norm(clean[1][0] - clean[0][0], clean[1][1] - clean[0][1])
                nx, ny = -t[1], t[0]
                scale = hw
            elif i == n - 1:
                t = _norm(clean[-1][0] - clean[-2][0], clean[-1][1] - clean[-2][1])
                nx, ny = -t[1], t[0]
                scale = hw
            else:
                t1 = _norm(clean[i][0] - clean[i - 1][0], clean[i][1] - clean[i - 1][1])
                t2 = _norm(clean[i + 1][0] - clean[i][0], clean[i + 1][1] - clean[i][1])
                n1 = (-t1[1], t1[0])
                n2 = (-t2[1], t2[0])
                bx, by = n1[0] + n2[0], n1[1] + n2[1]
                bl = math.hypot(bx, by)
                if bl < 1e-4:
                    nx, ny = n1
                    scale = hw
                else:
                    nx, ny = bx / bl, by / bl
                    dot = max(0.5, nx * n1[0] + ny * n1[1])
                    scale = min(hw * 1.5, hw / dot)
            left.append((clean[i][0] + nx * scale, clean[i][1] + ny * scale))
            right.append((clean[i][0] - nx * scale, clean[i][1] - ny * scale))
        self.add_poly(left + list(reversed(right)), clockwise=True)

    def line(self, x0, y0, x1, y1, width=None):
        self.stroke_poly([(x0, y0), (x1, y1)], width=width)

    def cubic(self, p0, p1, p2, p3, width=None, steps=18):
        pts = []
        for i in range(steps + 1):
            t = i / steps
            mt = 1.0 - t
            x = mt**3 * p0[0] + 3 * mt**2 * t * p1[0] + 3 * mt * t**2 * p2[0] + t**3 * p3[0]
            y = mt**3 * p0[1] + 3 * mt**2 * t * p1[1] + 3 * mt * t**2 * p2[1] + t**3 * p3[1]
            pts.append((x, y))
        self.stroke_poly(pts, width=width)

    def arc(self, cx, cy, rx, ry, a0_deg, a1_deg, width=None, steps=20, n=None):
        if n is None:
            n = self.sq_n
        exp = 2.0 / n
        pts = []
        for i in range(steps + 1):
            t = math.radians(a0_deg + (a1_deg - a0_deg) * i / steps)
            ct, st = math.cos(t), math.sin(t)
            x = cx + rx * (abs(ct) ** exp) * (1 if ct >= 0 else -1)
            y = cy + ry * (abs(st) ** exp) * (1 if st >= 0 else -1)
            pts.append((x, y))
        self.stroke_poly(pts, width=width)

    def dot(self, cx, cy, r=None):
        rad = r if r is not None else self.stroke * 0.62
        self.superellipse(cx, cy, rad, rad, n=2.0, steps=16, clockwise=True)

    def translate(self, dx, dy):
        self.contours = [[(x + int(round(dx)), y + int(round(dy))) for (x, y) in c] for c in self.contours]

    def merge(self, other: "ShapeCanvas", dx=0, dy=0):
        for c in other.contours:
            self.contours.append([(x + int(round(dx)), y + int(round(dy))) for (x, y) in c])

    def to_tt_glyph(self):
        pen = TTGlyphPen(None)
        for c in self.contours:
            if len(c) < 3:
                continue
            pen.moveTo(c[0])
            for pt in c[1:]:
                pen.lineTo(pt)
            pen.closePath()
        return pen.glyph()


# ---------------------------------------------------------------------------
# Diacritics (drawn centered at x=0, baseline at y=0, then placed on base glyph)
# ---------------------------------------------------------------------------
def draw_diacritic(name: str, sw: float, sq_n: float) -> ShapeCanvas:
    g = ShapeCanvas(stroke=sw, sq_n=sq_n)
    dsw = sw * 0.86
    if name == "acute":
        g.line(-38, 0, 56, 128, width=dsw)
    elif name == "grave":
        g.line(38, 0, -56, 128, width=dsw)
    elif name == "circumflex":
        g.stroke_poly([(-92, 0), (0, 118), (92, 0)], width=dsw * 0.92)
    elif name == "caron":
        g.stroke_poly([(-92, 118), (0, 0), (92, 118)], width=dsw * 0.92)
    elif name == "tilde":
        g.cubic((-105, 18), (-55, 110), (55, -26), (105, 68), width=dsw * 0.9, steps=16)
    elif name == "diaeresis":
        r = sw * 0.54
        g.dot(-78, 56, r)
        g.dot(78, 56, r)
    elif name == "dotabove":
        g.dot(0, 56, sw * 0.58)
    elif name == "ring":
        g.ring(0, 68, 66, 66, stroke=sw * 0.56, n=2.0, steps=24)
    elif name == "breve":
        g.arc(0, 108, 92, 88, 200, 340, width=dsw * 0.86, steps=16, n=2.0)
    elif name == "macron":
        g.line(-96, 48, 96, 48, width=dsw * 0.85)
    elif name == "ogonek":
        g.cubic((0, 12), (-46, -52), (-26, -138), (58, -148), width=dsw * 0.82, steps=14)
    elif name == "cedilla":
        g.line(0, 8, -10, -56, width=dsw * 0.72)
        g.arc(-4, -92, 48, 44, 95, -130, width=dsw * 0.75, steps=14, n=2.0)
    return g


# ---------------------------------------------------------------------------
# Base Glyph Library (parametric by style: Sans, Display, Mono)
# ---------------------------------------------------------------------------
class FontStyle:
    def __init__(self, family, subfamily, filename, weight, stroke, sq_n, x_scale, cap_h, x_h, mono_w=0, sb=58):
        self.family = family
        self.subfamily = subfamily
        self.filename = filename
        self.weight = weight
        self.stroke = stroke
        self.sq_n = sq_n
        self.x_scale = x_scale
        self.cap_h = cap_h
        self.x_h = x_h
        self.mono_w = mono_w
        self.sb = sb


STYLES = [
    FontStyle("Karrenta Sans", "Regular", "karrenta-sans-regular.woff", 400, 74, 2.15, 1.00, 700, 520, mono_w=0, sb=56),
    FontStyle("Karrenta Sans", "Bold", "karrenta-sans-bold.woff", 700, 114, 2.20, 1.02, 700, 525, mono_w=0, sb=54),
    FontStyle("Karrenta Display", "Regular", "karrenta-display-regular.woff", 400, 80, 3.05, 1.16, 710, 550, mono_w=0, sb=60),
    FontStyle("Karrenta Display", "Bold", "karrenta-display-bold.woff", 700, 124, 3.15, 1.18, 710, 555, mono_w=0, sb=58),
    FontStyle("Karrenta Mono", "Regular", "karrenta-mono-regular.woff", 400, 70, 2.35, 0.88, 690, 515, mono_w=600, sb=52),
    FontStyle("Karrenta Mono", "Bold", "karrenta-mono-bold.woff", 700, 108, 2.40, 0.88, 690, 520, mono_w=600, sb=50),
]


def _make_canvas(st: FontStyle) -> ShapeCanvas:
    return ShapeCanvas(stroke=st.stroke, sq_n=st.sq_n, x_scale=st.x_scale, cap_h=st.cap_h, x_h=st.x_h, mono_w=st.mono_w)


def _fit_width(st: FontStyle, raw_w: float) -> tuple[float, float]:
    """Returns (inner_width, advance_width)."""
    if st.mono_w > 0:
        adv = st.mono_w
        inner = min(adv - 96, max(180, raw_w * st.x_scale))
        return inner, adv
    inner = raw_w * st.x_scale
    return inner, int(round(inner + st.sb * 2))


def draw_base(ch: str, st: FontStyle) -> tuple[ShapeCanvas, int]:
    """Draw a base character and return (ShapeCanvas, advance_width)."""
    g = _make_canvas(st)
    sw = st.stroke
    hsw = sw * 0.5
    H = st.cap_h
    xh = st.x_h
    ov = 12  # optical overshoot for round shapes

    def box(raw_w):
        inner, adv = _fit_width(st, raw_w)
        x0 = (adv - inner) * 0.5
        x1 = x0 + inner
        xm = adv * 0.5
        return x0, xm, x1, inner, adv

    # Whitespace
    if ch in (" ", "\u00a0"):
        return g, (st.mono_w if st.mono_w else int(round(270 * st.x_scale)))

    # ---------------- UPPERCASE LATIN ----------------
    if ch == "A":
        x0, xm, x1, w, adv = box(540)
        g.line(x0 + hsw, 0, xm, H)
        g.line(x1 - hsw, 0, xm, H)
        g.line(x0 + w * 0.21, H * 0.34, x1 - w * 0.21, H * 0.34, sw * 0.9)
        return g, adv
    if ch == "B":
        x0, xm, x1, w, adv = box(490)
        g.rect(x0, 0, x0 + sw, H)
        mid = H * 0.52
        # Top bowl
        g.line(x0 + hsw, H - hsw, x0 + w * 0.56, H - hsw)
        g.line(x0 + hsw, mid, x0 + w * 0.58, mid)
        g.arc(x0 + w * 0.56, (H - hsw + mid) * 0.5, w * 0.36, (H - hsw - mid) * 0.5, -90, 90)
        # Bottom bowl
        g.line(x0 + hsw, hsw, x0 + w * 0.60, hsw)
        g.arc(x0 + w * 0.60, (mid + hsw) * 0.5, w * 0.38, (mid - hsw) * 0.5, -90, 90)
        return g, adv
    if ch == "C":
        x0, xm, x1, w, adv = box(520)
        g.arc(xm + 12, H * 0.5, w * 0.5, H * 0.5 + ov - hsw, 42, 318, steps=28)
        return g, adv
    if ch == "D":
        x0, xm, x1, w, adv = box(530)
        g.rect(x0, 0, x0 + sw, H)
        g.line(x0 + hsw, H - hsw, x0 + w * 0.44, H - hsw)
        g.line(x0 + hsw, hsw, x0 + w * 0.44, hsw)
        g.arc(x0 + w * 0.44, H * 0.5, w * 0.52, H * 0.5 - hsw, -90, 90, steps=24)
        return g, adv
    if ch == "E":
        x0, xm, x1, w, adv = box(450)
        g.rect(x0, 0, x0 + sw, H)
        g.rect(x0, H - sw, x1, H)
        g.rect(x0, H * 0.49 - hsw, x1 - w * 0.10, H * 0.49 + hsw)
        g.rect(x0, 0, x1, sw)
        return g, adv
    if ch == "F":
        x0, xm, x1, w, adv = box(440)
        g.rect(x0, 0, x0 + sw, H)
        g.rect(x0, H - sw, x1, H)
        g.rect(x0, H * 0.49 - hsw, x1 - w * 0.12, H * 0.49 + hsw)
        return g, adv
    if ch == "G":
        x0, xm, x1, w, adv = box(550)
        g.arc(xm + 8, H * 0.5, w * 0.48, H * 0.5 + ov - hsw, 40, 345, steps=30)
        g.rect(xm + 4, H * 0.43 - hsw, x1, H * 0.43 + hsw)
        g.rect(x1 - sw, 0, x1, H * 0.43 + hsw)
        return g, adv
    if ch == "H":
        x0, xm, x1, w, adv = box(530)
        g.rect(x0, 0, x0 + sw, H)
        g.rect(x1 - sw, 0, x1, H)
        g.rect(x0, H * 0.5 - hsw, x1, H * 0.5 + hsw)
        return g, adv
    if ch == "I":
        if st.mono_w:
            x0, xm, x1, w, adv = box(360)
            g.rect(xm - hsw, 0, xm + hsw, H)
            g.rect(x0 + 40, H - sw * 0.85, x1 - 40, H)
            g.rect(x0 + 40, 0, x1 - 40, sw * 0.85)
            return g, adv
        x0, xm, x1, w, adv = box(120)
        g.rect(xm - hsw, 0, xm + hsw, H)
        return g, adv
    if ch == "J":
        x0, xm, x1, w, adv = box(380)
        g.rect(x1 - sw, H * 0.28, x1, H)
        g.arc(xm - 10, H * 0.28, (x1 - hsw) - (xm - 10), H * 0.28 + ov - hsw, 0, -175, steps=18)
        return g, adv
    if ch == "K":
        x0, xm, x1, w, adv = box(500)
        g.rect(x0, 0, x0 + sw, H)
        g.line(x0 + sw * 0.7, H * 0.42, x1 - hsw * 0.5, H)
        g.line(x0 + w * 0.36, H * 0.55, x1 - hsw * 0.3, 0)
        return g, adv
    if ch == "L":
        x0, xm, x1, w, adv = box(430)
        g.rect(x0, 0, x0 + sw, H)
        g.rect(x0, 0, x1, sw)
        return g, adv
    if ch == "M":
        x0, xm, x1, w, adv = box(620)
        g.rect(x0, 0, x0 + sw, H)
        g.rect(x1 - sw, 0, x1, H)
        g.line(x0 + hsw, H - 10, xm, H * 0.20, sw * 0.92)
        g.line(x1 - hsw, H - 10, xm, H * 0.20, sw * 0.92)
        return g, adv
    if ch == "N":
        x0, xm, x1, w, adv = box(540)
        g.rect(x0, 0, x0 + sw, H)
        g.rect(x1 - sw, 0, x1, H)
        g.line(x0 + hsw, H - 10, x1 - hsw, 10, sw * 0.95)
        return g, adv
    if ch == "O":
        x0, xm, x1, w, adv = box(580)
        g.ring(xm, H * 0.5, w * 0.5, H * 0.5 + ov)
        return g, adv
    if ch == "P":
        x0, xm, x1, w, adv = box(480)
        g.rect(x0, 0, x0 + sw, H)
        mid = H * 0.44
        g.line(x0 + hsw, H - hsw, x0 + w * 0.56, H - hsw)
        g.line(x0 + hsw, mid, x0 + w * 0.56, mid)
        g.arc(x0 + w * 0.56, (H - hsw + mid) * 0.5, w * 0.40, (H - hsw - mid) * 0.5, -90, 90)
        return g, adv
    if ch == "Q":
        g, adv = draw_base("O", st)
        x0, xm, x1, w, _ = box(580)
        g.line(xm + w * 0.12, H * 0.22, x1 + 20, -68, sw * 0.9)
        return g, adv
    if ch == "R":
        g, adv = draw_base("P", st)
        x0, xm, x1, w, _ = box(480)
        g.line(x0 + w * 0.54, H * 0.44, x1 - hsw * 0.3, 0)
        return g, adv
    if ch == "S":
        x0, xm, x1, w, adv = box(470)
        g.arc(xm, H * 0.74, w * 0.44, H * 0.26 + ov - hsw, 22, 270, steps=20)
        g.arc(xm, H * 0.26, w * 0.46, H * 0.26 + ov - hsw, 90, -162, steps=20)
        return g, adv
    if ch == "T":
        x0, xm, x1, w, adv = box(500)
        g.rect(x0, H - sw, x1, H)
        g.rect(xm - hsw, 0, xm + hsw, H)
        return g, adv
    if ch == "U":
        x0, xm, x1, w, adv = box(530)
        g.rect(x0, H * 0.35, x0 + sw, H)
        g.rect(x1 - sw, H * 0.35, x1, H)
        g.arc(xm, H * 0.35, w * 0.5 - hsw, H * 0.35 + ov - hsw, 180, 360, steps=22)
        return g, adv
    if ch == "V":
        x0, xm, x1, w, adv = box(520)
        g.line(x0 + hsw, H, xm, 0)
        g.line(x1 - hsw, H, xm, 0)
        return g, adv
    if ch == "W":
        x0, xm, x1, w, adv = box(680)
        q1 = x0 + w * 0.27
        q3 = x1 - w * 0.27
        g.line(x0 + hsw, H, q1, 0, sw * 0.92)
        g.line(q1, 0, xm, H * 0.72, sw * 0.88)
        g.line(xm, H * 0.72, q3, 0, sw * 0.88)
        g.line(q3, 0, x1 - hsw, H, sw * 0.92)
        return g, adv
    if ch == "X":
        x0, xm, x1, w, adv = box(510)
        g.line(x0 + hsw, H, x1 - hsw, 0)
        g.line(x1 - hsw, H, x0 + hsw, 0)
        return g, adv
    if ch == "Y":
        x0, xm, x1, w, adv = box(510)
        g.line(x0 + hsw, H, xm, H * 0.44)
        g.line(x1 - hsw, H, xm, H * 0.44)
        g.rect(xm - hsw, 0, xm + hsw, H * 0.46)
        return g, adv
    if ch == "Z":
        x0, xm, x1, w, adv = box(480)
        g.rect(x0, H - sw, x1, H)
        g.line(x1 - hsw, H - hsw, x0 + hsw, hsw)
        g.rect(x0, 0, x1, sw)
        return g, adv

    # ---------------- LOWERCASE LATIN ----------------
    if ch == "a":
        x0, xm, x1, w, adv = box(450)
        g.rect(x1 - sw, 0, x1, xh * 0.66)
        g.arc(xm, xh * 0.66, w * 0.48 - hsw, xh * 0.34 + ov - hsw, 0, 155, steps=18)
        g.ring(xm - sw * 0.12, xh * 0.30, w * 0.46, xh * 0.30 + ov * 0.8, stroke=sw * 0.92)
        return g, adv
    if ch == "b":
        x0, xm, x1, w, adv = box(470)
        g.rect(x0, 0, x0 + sw, ASCENDER - 60)
        g.ring(xm + sw * 0.14, xh * 0.5, w * 0.46, xh * 0.5 + ov)
        return g, adv
    if ch == "c":
        x0, xm, x1, w, adv = box(430)
        g.arc(xm + 14, xh * 0.5, w * 0.5, xh * 0.5 + ov - hsw, 42, 318, steps=24)
        return g, adv
    if ch == "d":
        x0, xm, x1, w, adv = box(470)
        g.rect(x1 - sw, 0, x1, ASCENDER - 60)
        g.ring(xm - sw * 0.14, xh * 0.5, w * 0.46, xh * 0.5 + ov)
        return g, adv
    if ch == "e":
        x0, xm, x1, w, adv = box(460)
        g.arc(xm, xh * 0.5, w * 0.49 - hsw, xh * 0.5 + ov - hsw, 0, 326, steps=28)
        g.rect(x0 + hsw, xh * 0.48 - hsw * 0.85, x1 - hsw * 0.4, xh * 0.48 + hsw * 0.85)
        return g, adv
    if ch == "f":
        x0, xm, x1, w, adv = box(300)
        sx = x0 + w * 0.36
        g.rect(sx - hsw, 0, sx + hsw, ASCENDER - 170)
        g.arc(sx + w * 0.34, ASCENDER - 170, w * 0.34, 110, 180, 75, steps=14)
        g.rect(x0, xh - sw * 0.9, x1, xh)
        return g, adv
    if ch == "g":
        x0, xm, x1, w, adv = box(470)
        g.rect(x1 - sw, -80, x1, xh)
        g.ring(xm - sw * 0.14, xh * 0.5, w * 0.46, xh * 0.5 + ov)
        g.arc(xm - 6, -80, w * 0.46 - hsw, 115, 0, -155, steps=16)
        return g, adv
    if ch == "h":
        x0, xm, x1, w, adv = box(460)
        g.rect(x0, 0, x0 + sw, ASCENDER - 60)
        g.rect(x1 - sw, 0, x1, xh * 0.62)
        g.arc(xm, xh * 0.62, w * 0.5 - hsw, xh * 0.38 + ov - hsw, 0, 180, steps=18)
        return g, adv
    if ch in ("i", "ı"):
        if st.mono_w:
            x0, xm, x1, w, adv = box(340)
            g.rect(xm - hsw, 0, xm + hsw, xh)
            g.rect(x0 + 36, xh - sw * 0.82, xm + hsw, xh)
            g.rect(x0 + 30, 0, x1 - 30, sw * 0.82)
            if ch == "i":
                g.dot(xm, xh + 115)
            return g, adv
        x0, xm, x1, w, adv = box(110)
        g.rect(xm - hsw, 0, xm + hsw, xh)
        if ch == "i":
            g.dot(xm, xh + 115)
        return g, adv
    if ch == "j":
        x0, xm, x1, w, adv = box(220)
        g.rect(x1 - sw, -70, x1, xh)
        g.arc(x1 - hsw - 95, -70, 95, 115, 0, -140, steps=14)
        g.dot(x1 - hsw, xh + 115)
        return g, adv
    if ch == "k":
        x0, xm, x1, w, adv = box(440)
        g.rect(x0, 0, x0 + sw, ASCENDER - 60)
        g.line(x0 + sw * 0.7, xh * 0.42, x1 - hsw * 0.5, xh)
        g.line(x0 + w * 0.36, xh * 0.56, x1 - hsw * 0.3, 0)
        return g, adv
    if ch == "l":
        if st.mono_w:
            x0, xm, x1, w, adv = box(340)
            g.rect(xm - hsw, 0, xm + hsw, ASCENDER - 60)
            g.rect(x0 + 36, ASCENDER - 60 - sw * 0.82, xm + hsw, ASCENDER - 60)
            g.rect(x0 + 30, 0, x1 - 30, sw * 0.82)
            return g, adv
        x0, xm, x1, w, adv = box(110)
        g.rect(xm - hsw, 0, xm + hsw, ASCENDER - 60)
        return g, adv
    if ch == "m":
        x0, xm, x1, w, adv = box(670)
        g.rect(x0, 0, x0 + sw, xh)
        g.rect(xm - hsw, 0, xm + hsw, xh * 0.64)
        g.rect(x1 - sw, 0, x1, xh * 0.64)
        g.arc((x0 + xm) * 0.5, xh * 0.64, (xm - x0) * 0.5 - hsw * 0.5, xh * 0.36 + ov - hsw, 0, 180, steps=16)
        g.arc((xm + x1) * 0.5, xh * 0.64, (x1 - xm) * 0.5 - hsw * 0.5, xh * 0.36 + ov - hsw, 0, 180, steps=16)
        return g, adv
    if ch == "n":
        x0, xm, x1, w, adv = box(460)
        g.rect(x0, 0, x0 + sw, xh)
        g.rect(x1 - sw, 0, x1, xh * 0.62)
        g.arc(xm, xh * 0.62, w * 0.5 - hsw, xh * 0.38 + ov - hsw, 0, 180, steps=18)
        return g, adv
    if ch == "o":
        x0, xm, x1, w, adv = box(470)
        g.ring(xm, xh * 0.5, w * 0.5, xh * 0.5 + ov)
        return g, adv
    if ch == "p":
        x0, xm, x1, w, adv = box(470)
        g.rect(x0, DESCENDER + 10, x0 + sw, xh)
        g.ring(xm + sw * 0.14, xh * 0.5, w * 0.46, xh * 0.5 + ov)
        return g, adv
    if ch == "q":
        x0, xm, x1, w, adv = box(470)
        g.rect(x1 - sw, DESCENDER + 10, x1, xh)
        g.ring(xm - sw * 0.14, xh * 0.5, w * 0.46, xh * 0.5 + ov)
        return g, adv
    if ch == "r":
        x0, xm, x1, w, adv = box(310)
        g.rect(x0, 0, x0 + sw, xh)
        g.arc(x0 + w * 0.62, xh * 0.62, w * 0.62 - hsw, xh * 0.38 + ov - hsw, 180, 72, steps=14)
        return g, adv
    if ch == "s":
        x0, xm, x1, w, adv = box(400)
        g.arc(xm, xh * 0.74, w * 0.44, xh * 0.26 + ov - hsw, 22, 270, steps=18)
        g.arc(xm, xh * 0.26, w * 0.46, xh * 0.26 + ov - hsw, 90, -162, steps=18)
        return g, adv
    if ch == "t":
        x0, xm, x1, w, adv = box(310)
        sx = x0 + w * 0.38
        g.rect(sx - hsw, 95, sx + hsw, H - 40)
        g.arc(sx + w * 0.34, 95, w * 0.34, 95 + ov - hsw, 180, 290, steps=12)
        g.rect(x0, xh - sw * 0.9, x1, xh)
        return g, adv
    if ch == "u":
        x0, xm, x1, w, adv = box(460)
        g.rect(x0, xh * 0.38, x0 + sw, xh)
        g.rect(x1 - sw, 0, x1, xh)
        g.arc(xm, xh * 0.38, w * 0.5 - hsw, xh * 0.38 + ov - hsw, 180, 360, steps=18)
        return g, adv
    if ch == "v":
        x0, xm, x1, w, adv = box(440)
        g.line(x0 + hsw, xh, xm, 0)
        g.line(x1 - hsw, xh, xm, 0)
        return g, adv
    if ch == "w":
        x0, xm, x1, w, adv = box(600)
        q1 = x0 + w * 0.27
        q3 = x1 - w * 0.27
        g.line(x0 + hsw, xh, q1, 0, sw * 0.9)
        g.line(q1, 0, xm, xh * 0.76, sw * 0.86)
        g.line(xm, xh * 0.76, q3, 0, sw * 0.86)
        g.line(q3, 0, x1 - hsw, xh, sw * 0.9)
        return g, adv
    if ch == "x":
        x0, xm, x1, w, adv = box(430)
        g.line(x0 + hsw, xh, x1 - hsw, 0)
        g.line(x1 - hsw, xh, x0 + hsw, 0)
        return g, adv
    if ch == "y":
        x0, xm, x1, w, adv = box(440)
        g.line(x0 + hsw, xh, xm, 10)
        g.line(x1 - hsw, xh, x0 + w * 0.22, DESCENDER + 10)
        return g, adv
    if ch == "z":
        x0, xm, x1, w, adv = box(410)
        g.rect(x0, xh - sw * 0.92, x1, xh)
        g.line(x1 - hsw, xh - hsw, x0 + hsw, hsw)
        g.rect(x0, 0, x1, sw * 0.92)
        return g, adv

    # Special Latin
    if ch == "Ł":
        g, adv = draw_base("L", st)
        x0, xm, x1, w, _ = box(430)
        g.line(x0 - 45, H * 0.36, x0 + w * 0.64, H * 0.64, sw * 0.82)
        return g, adv
    if ch == "ł":
        g, adv = draw_base("l", st)
        x0, xm, x1, w, _ = box(250 if not st.mono_w else 340)
        if not st.mono_w:
            g = _make_canvas(st)
            g.rect(xm - hsw, 0, xm + hsw, ASCENDER - 60)
            g.line(xm - 78, xh * 0.56, xm + 78, xh * 0.90, sw * 0.78)
            return g, adv
        g.line(xm - 95, xh * 0.56, xm + 95, xh * 0.90, sw * 0.78)
        return g, adv
    if ch == "ß":
        x0, xm, x1, w, adv = box(470)
        g.rect(x0, 0, x0 + sw, H * 0.72)
        g.arc(xm, H * 0.72, w * 0.44 - hsw, H * 0.28 + ov - hsw, 180, -35, steps=18)
        g.arc(xm + 12, H * 0.26, w * 0.46 - hsw, H * 0.26 + ov - hsw, 90, -145, steps=18)
        return g, adv

    # ---------------- DIGITS ----------------
    if ch == "0":
        x0, xm, x1, w, adv = box(490)
        g.ring(xm, H * 0.5, w * 0.48, H * 0.5 + ov)
        if st.mono_w:
            g.line(x0 + w * 0.24, H * 0.22, x1 - w * 0.24, H * 0.78, sw * 0.72)
        return g, adv
    if ch == "1":
        x0, xm, x1, w, adv = box(420 if st.mono_w else 360)
        g.rect(xm - hsw + 25, 0, xm + hsw + 25, H)
        g.line(xm + 25, H - hsw, x0 + 30, H - 150, sw * 0.9)
        if st.mono_w:
            g.rect(x0 + 30, 0, x1 - 20, sw * 0.85)
        return g, adv
    if ch == "2":
        x0, xm, x1, w, adv = box(470)
        g.arc(xm, H * 0.72, w * 0.46 - hsw, H * 0.28 + ov - hsw, 170, -25, steps=20)
        g.line(x1 - w * 0.08, H * 0.58, x0 + hsw, sw * 0.6)
        g.rect(x0, 0, x1, sw)
        return g, adv
    if ch == "3":
        x0, xm, x1, w, adv = box(470)
        g.arc(xm, H * 0.74, w * 0.44 - hsw, H * 0.26 + ov - hsw, 165, -90, steps=18)
        g.arc(xm, H * 0.26, w * 0.47 - hsw, H * 0.26 + ov - hsw, 90, -170, steps=18)
        return g, adv
    if ch == "4":
        x0, xm, x1, w, adv = box(500)
        sx = x1 - w * 0.28
        g.rect(sx - hsw, 0, sx + hsw, H)
        g.line(sx, H - 15, x0 + hsw, H * 0.30)
        g.rect(x0, H * 0.28 - hsw, x1, H * 0.28 + hsw)
        return g, adv
    if ch == "5":
        x0, xm, x1, w, adv = box(470)
        g.rect(x0 + 18, H - sw, x1 - 16, H)
        g.rect(x0 + 18, H * 0.46, x0 + 18 + sw, H)
        g.arc(xm, H * 0.28, w * 0.48 - hsw, H * 0.28 + ov - hsw, 145, -165, steps=22)
        return g, adv
    if ch == "6":
        x0, xm, x1, w, adv = box(480)
        g.ring(xm, H * 0.29, w * 0.47, H * 0.29 + ov)
        g.arc(xm + 16, H * 0.48, w * 0.48 - hsw, H * 0.52 + ov - hsw, 185, 58, steps=20)
        return g, adv
    if ch == "7":
        x0, xm, x1, w, adv = box(460)
        g.rect(x0, H - sw, x1, H)
        g.line(x1 - hsw, H - hsw, x0 + w * 0.26, 0)
        return g, adv
    if ch == "8":
        x0, xm, x1, w, adv = box(480)
        g.ring(xm, H * 0.74, w * 0.43, H * 0.26 + ov)
        g.ring(xm, H * 0.27, w * 0.47, H * 0.27 + ov)
        return g, adv
    if ch == "9":
        x0, xm, x1, w, adv = box(480)
        g.ring(xm, H * 0.71, w * 0.47, H * 0.29 + ov)
        g.arc(xm - 16, H * 0.52, w * 0.48 - hsw, H * 0.52 + ov - hsw, 5, -122, steps=20)
        return g, adv

    # ---------------- CYRILLIC (RU + BE + UK + TT) ----------------
    # Shared homoglyphs with Latin
    cyr_same = {
        "А": "A", "В": "B", "Е": "E", "К": "K", "М": "M", "Н": "H", "О": "O", "Р": "P", "С": "C", "Т": "T", "Х": "X",
        "І": "I", "Ј": "J", "Ѕ": "S",
        "а": "a", "е": "e", "о": "o", "р": "p", "с": "c", "х": "x", "у": "y", "і": "i", "ј": "j", "ѕ": "s", "һ": "h",
    }
    if ch in cyr_same:
        return draw_base(cyr_same[ch], st)

    if ch == "Б":
        x0, xm, x1, w, adv = box(490)
        g.rect(x0, 0, x0 + sw, H)
        g.rect(x0, H - sw, x1 - 20, H)
        mid = H * 0.52
        g.line(x0 + hsw, mid, x0 + w * 0.56, mid)
        g.line(x0 + hsw, hsw, x0 + w * 0.56, hsw)
        g.arc(x0 + w * 0.56, (mid + hsw) * 0.5, w * 0.40, (mid - hsw) * 0.5, -90, 90)
        return g, adv
    if ch == "б":
        x0, xm, x1, w, adv = box(470)
        g.ring(xm, xh * 0.48, w * 0.47, xh * 0.48 + ov)
        g.cubic((x0 + hsw, xh * 0.52), (x0 + hsw, H - 15), (xm, H + 10), (x1 - 20, H + 30), steps=18)
        return g, adv
    if ch == "в":
        x0, xm, x1, w, adv = box(440)
        g.rect(x0, 0, x0 + sw, xh)
        mid = xh * 0.53
        g.line(x0 + hsw, xh - hsw, x0 + w * 0.54, xh - hsw)
        g.line(x0 + hsw, mid, x0 + w * 0.56, mid)
        g.arc(x0 + w * 0.54, (xh - hsw + mid) * 0.5, w * 0.36, (xh - hsw - mid) * 0.5, -90, 90)
        g.line(x0 + hsw, hsw, x0 + w * 0.58, hsw)
        g.arc(x0 + w * 0.58, (mid + hsw) * 0.5, w * 0.38, (mid - hsw) * 0.5, -90, 90)
        return g, adv
    if ch == "Г":
        x0, xm, x1, w, adv = box(420)
        g.rect(x0, 0, x0 + sw, H)
        g.rect(x0, H - sw, x1, H)
        return g, adv
    if ch == "г":
        x0, xm, x1, w, adv = box(370)
        g.rect(x0, 0, x0 + sw, xh)
        g.rect(x0, xh - sw * 0.92, x1, xh)
        return g, adv
    if ch == "Ґ":
        g, adv = draw_base("Г", st)
        x0, xm, x1, w, _ = box(420)
        g.rect(x1 - sw * 0.9, H - sw, x1, H + 115)
        return g, adv
    if ch == "ґ":
        g, adv = draw_base("г", st)
        x0, xm, x1, w, _ = box(370)
        g.rect(x1 - sw * 0.88, xh - sw * 0.9, x1, xh + 100)
        return g, adv
    if ch in ("Д", "д"):
        top = H if ch == "Д" else xh
        x0, xm, x1, w, adv = box(560 if ch == "Д" else 490)
        g.rect(x0, 0, x1, sw * 0.92)
        g.rect(x0, -125, x0 + sw * 0.9, sw * 0.92)
        g.rect(x1 - sw * 0.9, -125, x1, sw * 0.92)
        g.rect(x0 + w * 0.16, top - sw * 0.92, x1 - w * 0.10, top)
        g.rect(x1 - w * 0.10 - sw, 0, x1 - w * 0.10, top)
        g.cubic((x0 + w * 0.18 + hsw, top - hsw), (x0 + w * 0.18, top * 0.35), (x0 + w * 0.12, sw), (x0 + w * 0.08, hsw), steps=16)
        return g, adv
    if ch in ("Ж", "ж", "Җ", "җ"):
        top = H if ch in ("Ж", "Җ") else xh
        x0, xm, x1, w, adv = box(670 if top == H else 580)
        g.rect(xm - hsw, 0, xm + hsw, top)
        g.line(x0 + hsw, top, xm, top * 0.48, sw * 0.9)
        g.line(x0 + hsw, 0, xm, top * 0.52, sw * 0.9)
        g.line(x1 - hsw, top, xm, top * 0.48, sw * 0.9)
        g.line(x1 - hsw, 0, xm, top * 0.52, sw * 0.9)
        if ch in ("Җ", "җ"):
            g.rect(x1 - sw * 0.9, -135, x1 + 10, sw * 0.7)
        return g, adv
    if ch in ("З", "з"):
        top = H if ch == "З" else xh
        x0, xm, x1, w, adv = box(460 if top == H else 410)
        g.arc(xm, top * 0.74, w * 0.43 - hsw, top * 0.26 + ov - hsw, 160, -90, steps=18)
        g.arc(xm, top * 0.26, w * 0.46 - hsw, top * 0.26 + ov - hsw, 90, -165, steps=18)
        return g, adv
    if ch in ("И", "и"):
        top = H if ch == "И" else xh
        x0, xm, x1, w, adv = box(540 if top == H else 470)
        g.rect(x0, 0, x0 + sw, top)
        g.rect(x1 - sw, 0, x1, top)
        g.line(x0 + hsw, 12, x1 - hsw, top - 12, sw * 0.94)
        return g, adv
    if ch == "к":
        x0, xm, x1, w, adv = box(430)
        g.rect(x0, 0, x0 + sw, xh)
        g.line(x0 + sw * 0.7, xh * 0.42, x1 - hsw * 0.5, xh)
        g.line(x0 + w * 0.36, xh * 0.56, x1 - hsw * 0.3, 0)
        return g, adv
    if ch in ("Л", "л"):
        top = H if ch == "Л" else xh
        x0, xm, x1, w, adv = box(520 if top == H else 460)
        g.rect(x1 - sw, 0, x1, top)
        g.rect(x0 + w * 0.22, top - sw * 0.92, x1, top)
        g.cubic((x0 + w * 0.24 + hsw, top - hsw), (x0 + w * 0.22, top * 0.28), (x0 + w * 0.12, hsw), (x0 + hsw * 0.5, hsw), steps=18)
        return g, adv
    if ch == "м":
        x0, xm, x1, w, adv = box(560)
        g.rect(x0, 0, x0 + sw, xh)
        g.rect(x1 - sw, 0, x1, xh)
        g.line(x0 + hsw, xh - 8, xm, xh * 0.22, sw * 0.9)
        g.line(x1 - hsw, xh - 8, xm, xh * 0.22, sw * 0.9)
        return g, adv
    if ch == "н":
        x0, xm, x1, w, adv = box(460)
        g.rect(x0, 0, x0 + sw, xh)
        g.rect(x1 - sw, 0, x1, xh)
        g.rect(x0, xh * 0.5 - hsw * 0.9, x1, xh * 0.5 + hsw * 0.9)
        return g, adv
    if ch in ("Ң", "ң"):
        g, adv = draw_base("Н" if ch == "Ң" else "н", st)
        x0, xm, x1, w, _ = box(530 if ch == "Ң" else 460)
        g.rect(x1 - sw, 0, x1 + 52, sw * 0.85)
        g.rect(x1 + 52 - sw * 0.88, -135, x1 + 52, sw * 0.85)
        return g, adv
    if ch in ("П", "п"):
        top = H if ch == "П" else xh
        x0, xm, x1, w, adv = box(530 if top == H else 460)
        g.rect(x0, 0, x0 + sw, top)
        g.rect(x1 - sw, 0, x1, top)
        g.rect(x0, top - sw * 0.92, x1, top)
        return g, adv
    if ch == "т":
        x0, xm, x1, w, adv = box(440)
        g.rect(x0, xh - sw * 0.92, x1, xh)
        g.rect(xm - hsw, 0, xm + hsw, xh)
        return g, adv
    if ch == "У":
        x0, xm, x1, w, adv = box(500)
        g.line(x0 + hsw, H, xm, H * 0.34)
        g.line(x1 - hsw, H, x0 + w * 0.20, 0)
        return g, adv
    if ch in ("Ү", "ү"):
        top = H if ch == "Ү" else xh
        bot = 0 if ch == "Ү" else DESCENDER + 10
        x0, xm, x1, w, adv = box(500 if ch == "Ү" else 440)
        g.line(x0 + hsw, top, xm, top * 0.38)
        g.line(x1 - hsw, top, xm, top * 0.38)
        g.rect(xm - hsw, bot, xm + hsw, top * 0.42)
        return g, adv
    if ch in ("Ф", "ф"):
        top = H if ch == "Ф" else xh
        x0, xm, x1, w, adv = box(620 if top == H else 560)
        g.rect(xm - hsw, 0 if top == H else DESCENDER + 10, xm + hsw, H if top == H else ASCENDER - 90)
        g.ring(xm, top * 0.52, w * 0.48, top * 0.36 + ov)
        return g, adv
    if ch in ("Ц", "ц"):
        top = H if ch == "Ц" else xh
        x0, xm, x1, w, adv = box(540 if top == H else 470)
        g.rect(x0, 0, x0 + sw, top)
        g.rect(x1 - sw - 26, 0, x1 - 26, top)
        g.rect(x0, 0, x1 + 22, sw * 0.9)
        g.rect(x1 + 22 - sw * 0.88, -135, x1 + 22, sw * 0.9)
        return g, adv
    if ch in ("Ч", "ч"):
        top = H if ch == "Ч" else xh
        x0, xm, x1, w, adv = box(500 if top == H else 440)
        g.rect(x1 - sw, 0, x1, top)
        g.rect(x0, top * 0.44, x0 + sw, top)
        g.arc(xm, top * 0.46, w * 0.5 - hsw, top * 0.14 + sw * 0.4, 180, 360, steps=16)
        return g, adv
    if ch in ("Ш", "ш", "Щ", "щ"):
        top = H if ch in ("Ш", "Щ") else xh
        x0, xm, x1, w, adv = box(670 if top == H else 600)
        g.rect(x0, 0, x0 + sw, top)
        g.rect(xm - hsw, 0, xm + hsw, top)
        g.rect(x1 - sw, 0, x1, top)
        g.rect(x0, 0, x1, sw * 0.92)
        if ch in ("Щ", "щ"):
            g.rect(x1 - sw, 0, x1 + 42, sw * 0.92)
            g.rect(x1 + 42 - sw * 0.88, -135, x1 + 42, sw * 0.92)
        return g, adv
    if ch in ("Ъ", "ъ"):
        top = H if ch == "Ъ" else xh
        x0, xm, x1, w, adv = box(530 if top == H else 470)
        sx = x0 + w * 0.24
        g.rect(x0, top - sw * 0.9, sx + sw, top)
        g.rect(sx, 0, sx + sw, top)
        mid = top * 0.54
        g.line(sx + hsw, mid, sx + w * 0.42, mid)
        g.line(sx + hsw, hsw, sx + w * 0.42, hsw)
        g.arc(sx + w * 0.42, (mid + hsw) * 0.5, w * 0.32, (mid - hsw) * 0.5, -90, 90)
        return g, adv
    if ch in ("Ы", "ы"):
        top = H if ch == "Ы" else xh
        x0, xm, x1, w, adv = box(620 if top == H else 550)
        g.rect(x0, 0, x0 + sw, top)
        mid = top * 0.54
        g.line(x0 + hsw, mid, x0 + w * 0.40, mid)
        g.line(x0 + hsw, hsw, x0 + w * 0.40, hsw)
        g.arc(x0 + w * 0.40, (mid + hsw) * 0.5, w * 0.28, (mid - hsw) * 0.5, -90, 90)
        g.rect(x1 - sw, 0, x1, top)
        return g, adv
    if ch in ("Ь", "ь"):
        top = H if ch == "Ь" else xh
        x0, xm, x1, w, adv = box(470 if top == H else 420)
        g.rect(x0, 0, x0 + sw, top)
        mid = top * 0.54
        g.line(x0 + hsw, mid, x0 + w * 0.54, mid)
        g.line(x0 + hsw, hsw, x0 + w * 0.54, hsw)
        g.arc(x0 + w * 0.54, (mid + hsw) * 0.5, w * 0.40, (mid - hsw) * 0.5, -90, 90)
        return g, adv
    if ch in ("Э", "э"):
        top = H if ch == "Э" else xh
        x0, xm, x1, w, adv = box(500 if top == H else 430)
        g.arc(xm - 12, top * 0.5, w * 0.48, top * 0.5 + ov - hsw, -138, 138, steps=26)
        g.rect(xm - w * 0.16, top * 0.5 - hsw * 0.88, x1 - hsw, top * 0.5 + hsw * 0.88)
        return g, adv
    if ch in ("Є", "є"):
        top = H if ch == "Є" else xh
        x0, xm, x1, w, adv = box(500 if top == H else 430)
        g.arc(xm + 12, top * 0.5, w * 0.48, top * 0.5 + ov - hsw, 42, 318, steps=26)
        g.rect(x0 + hsw, top * 0.5 - hsw * 0.88, xm + w * 0.18, top * 0.5 + hsw * 0.88)
        return g, adv
    if ch in ("Ю", "ю"):
        top = H if ch == "Ю" else xh
        x0, xm, x1, w, adv = box(650 if top == H else 570)
        g.rect(x0, 0, x0 + sw, top)
        g.rect(x0 + sw * 0.5, top * 0.5 - hsw * 0.85, x0 + w * 0.34, top * 0.5 + hsw * 0.85)
        g.ring(x0 + w * 0.66, top * 0.5, w * 0.34, top * 0.5 + ov)
        return g, adv
    if ch in ("Я", "я"):
        top = H if ch == "Я" else xh
        x0, xm, x1, w, adv = box(490 if top == H else 430)
        g.rect(x1 - sw, 0, x1, top)
        mid = top * 0.46
        g.line(x1 - hsw, top - hsw, x1 - w * 0.56, top - hsw)
        g.line(x1 - hsw, mid, x1 - w * 0.56, mid)
        g.arc(x1 - w * 0.56, (top - hsw + mid) * 0.5, w * 0.40, (top - hsw - mid) * 0.5, 90, 270)
        g.line(x1 - w * 0.54, mid, x0 + hsw * 0.4, 0)
        return g, adv

    # Tatar Cyrillic Extended (Әә Өө Һ)
    if ch in ("Ә", "ә"):
        top = H if ch == "Ә" else xh
        x0, xm, x1, w, adv = box(500 if top == H else 450)
        g.arc(xm, top * 0.5, w * 0.49 - hsw, top * 0.5 + ov - hsw, 180, -146, steps=28)
        g.rect(x0 + hsw * 0.4, top * 0.50 - hsw * 0.85, x1 - hsw, top * 0.50 + hsw * 0.85)
        return g, adv
    if ch in ("Ө", "ө"):
        top = H if ch == "Ө" else xh
        x0, xm, x1, w, adv = box(570 if top == H else 470)
        g.ring(xm, top * 0.5, w * 0.5, top * 0.5 + ov)
        g.rect(x0 + hsw, top * 0.5 - hsw * 0.82, x1 - hsw, top * 0.5 + hsw * 0.82)
        return g, adv
    if ch == "Һ":
        x0, xm, x1, w, adv = box(510)
        g.rect(x0, 0, x0 + sw, H)
        g.rect(x1 - sw, 0, x1, H * 0.52)
        g.arc(xm, H * 0.52, w * 0.5 - hsw, H * 0.24 + ov - hsw, 0, 180, steps=18)
        return g, adv

    # ---------------- PUNCTUATION & SYMBOLS ----------------
    if ch == ".":
        x0, xm, x1, w, adv = box(140)
        g.dot(xm, hsw * 1.15, sw * 0.64)
        return g, adv
    if ch == ",":
        x0, xm, x1, w, adv = box(140)
        g.dot(xm, hsw * 1.15, sw * 0.62)
        g.line(xm + 12, hsw, xm - 34, -125, sw * 0.68)
        return g, adv
    if ch == ":":
        x0, xm, x1, w, adv = box(150)
        g.dot(xm, hsw * 1.2, sw * 0.62)
        g.dot(xm, xh * 0.78, sw * 0.62)
        return g, adv
    if ch == ";":
        x0, xm, x1, w, adv = box(150)
        g.dot(xm, xh * 0.78, sw * 0.62)
        g.dot(xm, hsw * 1.15, sw * 0.62)
        g.line(xm + 12, hsw, xm - 34, -125, sw * 0.68)
        return g, adv
    if ch == "!":
        x0, xm, x1, w, adv = box(150)
        g.rect(xm - hsw, 195, xm + hsw, H)
        g.dot(xm, hsw * 1.15, sw * 0.64)
        return g, adv
    if ch == "¡":
        x0, xm, x1, w, adv = box(150)
        g.rect(xm - hsw, DESCENDER + 20, xm + hsw, xh - 165)
        g.dot(xm, xh - hsw, sw * 0.64)
        return g, adv
    if ch == "?":
        x0, xm, x1, w, adv = box(410)
        g.arc(xm, H * 0.74, w * 0.44 - hsw, H * 0.26 + ov - hsw, 170, -85, steps=18)
        g.rect(xm - hsw, 195, xm + hsw, H * 0.50)
        g.dot(xm, hsw * 1.15, sw * 0.64)
        return g, adv
    if ch == "¿":
        x0, xm, x1, w, adv = box(410)
        g.arc(xm, DESCENDER + H * 0.26, w * 0.44 - hsw, H * 0.26 + ov - hsw, -10, -265, steps=18)
        g.rect(xm - hsw, H * 0.22, xm + hsw, xh - 155)
        g.dot(xm, xh - hsw, sw * 0.64)
        return g, adv
    if ch in ("-", "−"):
        x0, xm, x1, w, adv = box(310 if ch == "-" else 440)
        g.rect(x0, H * 0.42 - hsw * 0.85, x1, H * 0.42 + hsw * 0.85)
        return g, adv
    if ch == "–":
        x0, xm, x1, w, adv = box(440)
        g.rect(x0, H * 0.42 - hsw * 0.8, x1, H * 0.42 + hsw * 0.8)
        return g, adv
    if ch == "—":
        x0, xm, x1, w, adv = box(680)
        g.rect(x0, H * 0.42 - hsw * 0.8, x1, H * 0.42 + hsw * 0.8)
        return g, adv
    if ch == "_":
        x0, xm, x1, w, adv = box(460)
        g.rect(x0, -110, x1, -110 + sw * 0.82)
        return g, adv
    if ch == "+":
        x0, xm, x1, w, adv = box(440)
        cy = H * 0.44
        g.rect(x0, cy - hsw * 0.85, x1, cy + hsw * 0.85)
        g.rect(xm - hsw * 0.85, cy - w * 0.5, xm + hsw * 0.85, cy + w * 0.5)
        return g, adv
    if ch == "=":
        x0, xm, x1, w, adv = box(440)
        g.rect(x0, H * 0.55 - hsw * 0.8, x1, H * 0.55 + hsw * 0.8)
        g.rect(x0, H * 0.31 - hsw * 0.8, x1, H * 0.31 + hsw * 0.8)
        return g, adv
    if ch == "/":
        x0, xm, x1, w, adv = box(340)
        g.line(x0 + hsw, -60, x1 - hsw, H + 40, sw * 0.88)
        return g, adv
    if ch == "\\":
        x0, xm, x1, w, adv = box(340)
        g.line(x0 + hsw, H + 40, x1 - hsw, -60, sw * 0.88)
        return g, adv
    if ch == "|":
        x0, xm, x1, w, adv = box(150)
        g.rect(xm - hsw * 0.8, DESCENDER, xm + hsw * 0.8, ASCENDER)
        return g, adv
    if ch == "(":
        x0, xm, x1, w, adv = box(240)
        g.cubic((x1 - 20, H + 40), (x0 + 10, H * 0.65), (x0 + 10, H * 0.25), (x1 - 20, -110), sw * 0.88)
        return g, adv
    if ch == ")":
        x0, xm, x1, w, adv = box(240)
        g.cubic((x0 + 20, H + 40), (x1 - 10, H * 0.65), (x1 - 10, H * 0.25), (x0 + 20, -110), sw * 0.88)
        return g, adv
    if ch == "[":
        x0, xm, x1, w, adv = box(250)
        g.rect(x0 + 20, -100, x0 + 20 + sw * 0.88, H + 30)
        g.rect(x0 + 20, H + 30 - sw * 0.85, x1, H + 30)
        g.rect(x0 + 20, -100, x1, -100 + sw * 0.85)
        return g, adv
    if ch == "]":
        x0, xm, x1, w, adv = box(250)
        g.rect(x1 - 20 - sw * 0.88, -100, x1 - 20, H + 30)
        g.rect(x0, H + 30 - sw * 0.85, x1 - 20, H + 30)
        g.rect(x0, -100, x1 - 20, -100 + sw * 0.85)
        return g, adv
    if ch == "{":
        x0, xm, x1, w, adv = box(290)
        g.stroke_poly([(x1, H + 20), (xm, H + 20), (xm, H * 0.45), (x0 + 10, H * 0.38), (xm, H * 0.31), (xm, -100), (x1, -100)], sw * 0.84)
        return g, adv
    if ch == "}":
        x0, xm, x1, w, adv = box(290)
        g.stroke_poly([(x0, H + 20), (xm, H + 20), (xm, H * 0.45), (x1 - 10, H * 0.38), (xm, H * 0.31), (xm, -100), (x0, -100)], sw * 0.84)
        return g, adv
    if ch == "<":
        x0, xm, x1, w, adv = box(400)
        g.stroke_poly([(x1 - 20, H * 0.72), (x0 + 20, H * 0.42), (x1 - 20, H * 0.12)], sw * 0.88)
        return g, adv
    if ch == ">":
        x0, xm, x1, w, adv = box(400)
        g.stroke_poly([(x0 + 20, H * 0.72), (x1 - 20, H * 0.42), (x0 + 20, H * 0.12)], sw * 0.88)
        return g, adv
    if ch == "«":
        x0, xm, x1, w, adv = box(440)
        g.stroke_poly([(xm - 10, xh * 0.82), (x0 + 10, xh * 0.48), (xm - 10, xh * 0.14)], sw * 0.8)
        g.stroke_poly([(x1 - 10, xh * 0.82), (xm + 10, xh * 0.48), (x1 - 10, xh * 0.14)], sw * 0.8)
        return g, adv
    if ch == "»":
        x0, xm, x1, w, adv = box(440)
        g.stroke_poly([(x0 + 10, xh * 0.82), (xm - 10, xh * 0.48), (x0 + 10, xh * 0.14)], sw * 0.8)
        g.stroke_poly([(xm + 10, xh * 0.82), (x1 - 10, xh * 0.48), (xm + 10, xh * 0.14)], sw * 0.8)
        return g, adv
    if ch in ("'", "’", "‘"):
        x0, xm, x1, w, adv = box(140)
        g.rect(xm - hsw * 0.8, H - 210, xm + hsw * 0.8, H)
        return g, adv
    if ch in ('"', "“", "”"):
        x0, xm, x1, w, adv = box(280)
        g.rect(x0 + 20, H - 200, x0 + 20 + sw * 0.78, H)
        g.rect(x1 - 20 - sw * 0.78, H - 200, x1 - 20, H)
        return g, adv
    if ch == "„":
        x0, xm, x1, w, adv = box(280)
        g.rect(x0 + 20, -90, x0 + 20 + sw * 0.78, 90)
        g.rect(x1 - 20 - sw * 0.78, -90, x1 - 20, 90)
        return g, adv
    if ch == "`":
        x0, xm, x1, w, adv = box(240)
        g.line(xm - 50, H + 10, xm + 40, H - 120, sw * 0.8)
        return g, adv
    if ch == "~":
        x0, xm, x1, w, adv = box(440)
        g.cubic((x0, H * 0.42), (x0 + w * 0.35, H * 0.62), (x1 - w * 0.35, H * 0.24), (x1, H * 0.46), sw * 0.85)
        return g, adv
    if ch == "^":
        x0, xm, x1, w, adv = box(400)
        g.stroke_poly([(x0 + 20, H * 0.56), (xm, H), (x1 - 20, H * 0.56)], sw * 0.85)
        return g, adv
    if ch == "*":
        x0, xm, x1, w, adv = box(380)
        cy = H * 0.68
        r = 145
        for ang in (90, 30, -30):
            dx = r * math.cos(math.radians(ang))
            dy = r * math.sin(math.radians(ang))
            g.line(xm - dx, cy - dy, xm + dx, cy + dy, sw * 0.74)
        return g, adv
    if ch == "#":
        x0, xm, x1, w, adv = box(500)
        g.line(x0 + w * 0.26, 0, x0 + w * 0.38, H, sw * 0.84)
        g.line(x1 - w * 0.38, 0, x1 - w * 0.26, H, sw * 0.84)
        g.rect(x0, H * 0.66 - hsw * 0.8, x1, H * 0.66 + hsw * 0.8)
        g.rect(x0, H * 0.32 - hsw * 0.8, x1, H * 0.32 + hsw * 0.8)
        return g, adv
    if ch == "%":
        x0, xm, x1, w, adv = box(600)
        g.line(x0 + w * 0.16, 0, x1 - w * 0.16, H, sw * 0.84)
        g.ring(x0 + w * 0.24, H * 0.76, 118, 118, stroke=sw * 0.74, n=2.0)
        g.ring(x1 - w * 0.24, H * 0.24, 118, 118, stroke=sw * 0.74, n=2.0)
        return g, adv
    if ch == "@":
        x0, xm, x1, w, adv = box(640)
        g.arc(xm, H * 0.48, w * 0.48 - hsw * 0.8, H * 0.48 - hsw * 0.8, -50, 355, sw * 0.78, steps=30)
        g.ring(xm - 10, H * 0.48, w * 0.22, H * 0.23, stroke=sw * 0.76)
        g.rect(xm + w * 0.16, H * 0.26, xm + w * 0.16 + sw * 0.74, H * 0.70)
        return g, adv
    if ch == "&":
        x0, xm, x1, w, adv = box(540)
        g.ring(xm - 16, H * 0.74, 130, 128, stroke=sw * 0.86)
        g.ring(xm - 28, H * 0.26, 168, 164, stroke=sw * 0.88)
        g.line(xm - 60, H * 0.56, x1 - 10, 0, sw * 0.88)
        return g, adv
    if ch == "$":
        g, adv = draw_base("S", st)
        x0, xm, x1, w, _ = box(470)
        g.rect(xm - hsw * 0.78, -95, xm + hsw * 0.78, H + 95)
        return g, adv
    if ch == "€":
        g, adv = draw_base("C", st)
        x0, xm, x1, w, _ = box(520)
        g.rect(x0 - 35, H * 0.58 - hsw * 0.75, xm + 65, H * 0.58 + hsw * 0.75)
        g.rect(x0 - 35, H * 0.38 - hsw * 0.75, xm + 45, H * 0.38 + hsw * 0.75)
        return g, adv
    if ch == "₽":
        g, adv = draw_base("P", st)
        x0, xm, x1, w, _ = box(480)
        g.rect(x0 - 45, H * 0.44 - hsw * 0.75, x0 + w * 0.56, H * 0.44 + hsw * 0.75)
        g.rect(x0 - 45, H * 0.24 - hsw * 0.75, x0 + w * 0.58, H * 0.24 + hsw * 0.75)
        return g, adv
    if ch == "₴":
        g, adv = draw_base("S", st)
        x0, xm, x1, w, _ = box(470)
        g.rect(x0 - 35, H * 0.58 - hsw * 0.72, x1 + 35, H * 0.58 + hsw * 0.72)
        g.rect(x0 - 35, H * 0.38 - hsw * 0.72, x1 + 35, H * 0.38 + hsw * 0.72)
        return g, adv
    if ch == "№":
        x0, xm, x1, w, adv = box(720)
        g.rect(x0, 0, x0 + sw * 0.85, H)
        g.rect(xm - sw * 0.85, 0, xm, H)
        g.line(x0 + hsw * 0.85, H - 10, xm - hsw * 0.85, 10, sw * 0.82)
        g.ring(x1 - 125, H * 0.66, 115, 130, stroke=sw * 0.74)
        g.rect(x1 - 240, H * 0.28, x1 - 10, H * 0.28 + sw * 0.72)
        return g, adv
    if ch == "·":
        x0, xm, x1, w, adv = box(180)
        g.dot(xm, xh * 0.54, sw * 0.68)
        return g, adv
    if ch == "•":
        x0, xm, x1, w, adv = box(280)
        g.dot(xm, H * 0.46, sw * 1.15)
        return g, adv
    if ch == "…":
        x0, xm, x1, w, adv = box(540)
        r = sw * 0.56
        g.dot(x0 + r, r, r)
        g.dot(xm, r, r)
        g.dot(x1 - r, r, r)
        return g, adv
    if ch == "°":
        x0, xm, x1, w, adv = box(300)
        g.ring(xm, H - 125, 108, 108, stroke=sw * 0.72, n=2.0)
        return g, adv
    if ch == "×":
        x0, xm, x1, w, adv = box(440)
        cy = H * 0.44
        r = w * 0.38
        g.line(xm - r, cy - r, xm + r, cy + r, sw * 0.84)
        g.line(xm - r, cy + r, xm + r, cy - r, sw * 0.84)
        return g, adv
    if ch == "÷":
        x0, xm, x1, w, adv = box(440)
        cy = H * 0.44
        g.rect(x0, cy - hsw * 0.82, x1, cy + hsw * 0.82)
        g.dot(xm, cy + 160, sw * 0.62)
        g.dot(xm, cy - 160, sw * 0.62)
        return g, adv
    if ch == "±":
        x0, xm, x1, w, adv = box(440)
        cy = H * 0.54
        g.rect(x0, cy - hsw * 0.8, x1, cy + hsw * 0.8)
        g.rect(xm - hsw * 0.8, cy - 165, xm + hsw * 0.8, cy + 165)
        g.rect(x0, H * 0.16 - hsw * 0.8, x1, H * 0.16 + hsw * 0.8)
        return g, adv
    if ch == "©":
        x0, xm, x1, w, adv = box(640)
        g.ring(xm, H * 0.5, w * 0.48, H * 0.48, stroke=sw * 0.68, n=2.0)
        g.arc(xm + 12, H * 0.5, w * 0.22, H * 0.22, 42, 318, sw * 0.7, steps=20)
        return g, adv
    if ch == "→":
        x0, xm, x1, w, adv = box(600)
        cy = H * 0.46
        g.rect(x0, cy - hsw * 0.82, x1 - hsw, cy + hsw * 0.82)
        g.stroke_poly([(x1 - 190, cy + 165), (x1 - hsw, cy), (x1 - 190, cy - 165)], sw * 0.84)
        return g, adv
    if ch == "←":
        x0, xm, x1, w, adv = box(600)
        cy = H * 0.46
        g.rect(x0 + hsw, cy - hsw * 0.82, x1, cy + hsw * 0.82)
        g.stroke_poly([(x0 + 190, cy + 165), (x0 + hsw, cy), (x0 + 190, cy - 165)], sw * 0.84)
        return g, adv
    if ch == "↑":
        x0, xm, x1, w, adv = box(460)
        g.rect(xm - hsw * 0.82, 40, xm + hsw * 0.82, H - hsw)
        g.stroke_poly([(xm - 155, H - 185), (xm, H - hsw), (xm + 155, H - 185)], sw * 0.84)
        return g, adv
    if ch == "↓":
        x0, xm, x1, w, adv = box(460)
        g.rect(xm - hsw * 0.82, 40 + hsw, xm + hsw * 0.82, H)
        g.stroke_poly([(xm - 155, 225), (xm, 40 + hsw), (xm + 155, 225)], sw * 0.84)
        return g, adv
    if ch == "↔":
        x0, xm, x1, w, adv = box(640)
        cy = H * 0.46
        g.rect(x0 + hsw, cy - hsw * 0.8, x1 - hsw, cy + hsw * 0.8)
        g.stroke_poly([(x0 + 160, cy + 145), (x0 + hsw, cy), (x0 + 160, cy - 145)], sw * 0.82)
        g.stroke_poly([(x1 - 160, cy + 145), (x1 - hsw, cy), (x1 - 160, cy - 145)], sw * 0.82)
        return g, adv
    if ch == "✓":
        x0, xm, x1, w, adv = box(540)
        g.stroke_poly([(x0 + 20, H * 0.36), (x0 + w * 0.38, H * 0.12), (x1 - 10, H * 0.86)], sw * 0.92)
        return g, adv
    if ch in ("✕", "✗"):
        return draw_base("×", st)
    if ch == "›":
        x0, xm, x1, w, adv = box(280)
        g.stroke_poly([(x0 + 20, xh * 0.82), (x1 - 20, xh * 0.48), (x0 + 20, xh * 0.14)], sw * 0.82)
        return g, adv
    if ch == "‹":
        x0, xm, x1, w, adv = box(280)
        g.stroke_poly([(x1 - 20, xh * 0.82), (x0 + 20, xh * 0.48), (x1 - 20, xh * 0.14)], sw * 0.82)
        return g, adv
    if ch == "✦":
        x0, xm, x1, w, adv = box(560)
        cy = H * 0.48
        r = 250
        ir = 72
        pts = [(xm, cy + r), (xm + ir, cy + ir), (xm + r, cy), (xm + ir, cy - ir), (xm, cy - r), (xm - ir, cy - ir), (xm - r, cy), (xm - ir, cy + ir)]
        g.add_poly(pts, clockwise=True)
        return g, adv
    if ch == "☾":
        x0, xm, x1, w, adv = box(520)
        g.arc(xm + 20, H * 0.5, 220, 240, 55, 305, sw * 0.9, steps=24)
        return g, adv

    # Fallback .notdef box
    x0, xm, x1, w, adv = box(480)
    g.rect(x0, 0, x1, H, clockwise=True)
    g.rect(x0 + sw, sw, x1 - sw, H - sw, clockwise=False)
    return g, adv


# ---------------------------------------------------------------------------
# Composed Diacritic Characters (PL, ES, BE, UK, RU, pan-European)
# (char, base_char, diacritic_name, pos_mode)
# pos_mode: 'top_cap', 'top_x', 'ogonek_r', 'cedilla'
# ---------------------------------------------------------------------------
COMPOSED = [
    # Polish
    ("Ą", "A", "ogonek", "ogonek_r"), ("ą", "a", "ogonek", "ogonek_r"),
    ("Ć", "C", "acute", "top_cap"),   ("ć", "c", "acute", "top_x"),
    ("Ę", "E", "ogonek", "ogonek_r"), ("ę", "e", "ogonek", "ogonek_r"),
    ("Ń", "N", "acute", "top_cap"),   ("ń", "n", "acute", "top_x"),
    ("Ó", "O", "acute", "top_cap"),   ("ó", "o", "acute", "top_x"),
    ("Ś", "S", "acute", "top_cap"),   ("ś", "s", "acute", "top_x"),
    ("Ź", "Z", "acute", "top_cap"),   ("ź", "z", "acute", "top_x"),
    ("Ż", "Z", "dotabove", "top_cap"),("ż", "z", "dotabove", "top_x"),
    # Spanish & Western European
    ("Á", "A", "acute", "top_cap"),   ("á", "a", "acute", "top_x"),
    ("É", "E", "acute", "top_cap"),   ("é", "e", "acute", "top_x"),
    ("Í", "I", "acute", "top_cap"),   ("í", "ı", "acute", "top_x"),
    ("Ú", "U", "acute", "top_cap"),   ("ú", "u", "acute", "top_x"),
    ("Ü", "U", "diaeresis", "top_cap"),("ü", "u", "diaeresis", "top_x"),
    ("Ñ", "N", "tilde", "top_cap"),   ("ñ", "n", "tilde", "top_x"),
    ("À", "A", "grave", "top_cap"),   ("à", "a", "grave", "top_x"),
    ("È", "E", "grave", "top_cap"),   ("è", "e", "grave", "top_x"),
    ("Ì", "I", "grave", "top_cap"),   ("ì", "ı", "grave", "top_x"),
    ("Ò", "O", "grave", "top_cap"),   ("ò", "o", "grave", "top_x"),
    ("Ù", "U", "grave", "top_cap"),   ("ù", "u", "grave", "top_x"),
    ("Â", "A", "circumflex", "top_cap"),("â", "a", "circumflex", "top_x"),
    ("Ê", "E", "circumflex", "top_cap"),("ê", "e", "circumflex", "top_x"),
    ("Î", "I", "circumflex", "top_cap"),("î", "ı", "circumflex", "top_x"),
    ("Ô", "O", "circumflex", "top_cap"),("ô", "o", "circumflex", "top_x"),
    ("Û", "U", "circumflex", "top_cap"),("û", "u", "circumflex", "top_x"),
    ("Ä", "A", "diaeresis", "top_cap"),("ä", "a", "diaeresis", "top_x"),
    ("Ö", "O", "diaeresis", "top_cap"),("ö", "o", "diaeresis", "top_x"),
    ("Ë", "E", "diaeresis", "top_cap"),("ë", "e", "diaeresis", "top_x"),
    ("Ï", "I", "diaeresis", "top_cap"),("ï", "ı", "diaeresis", "top_x"),
    ("Ÿ", "Y", "diaeresis", "top_cap"),("ÿ", "y", "diaeresis", "top_x"),
    ("Å", "A", "ring", "top_cap"),    ("å", "a", "ring", "top_x"),
    ("Ç", "C", "cedilla", "cedilla"), ("ç", "c", "cedilla", "cedilla"),
    ("Č", "C", "caron", "top_cap"),   ("č", "c", "caron", "top_x"),
    ("Š", "S", "caron", "top_cap"),   ("š", "s", "caron", "top_x"),
    ("Ž", "Z", "caron", "top_cap"),   ("ž", "z", "caron", "top_x"),
    # Cyrillic composed (RU, BE, UK)
    ("Ё", "Е", "diaeresis", "top_cap"),("ё", "е", "diaeresis", "top_x"),
    ("Й", "И", "breve", "top_cap"),    ("й", "и", "breve", "top_x"),
    ("Ї", "І", "diaeresis", "top_cap"),("ї", "ı", "diaeresis", "top_x"),
    ("Ў", "У", "breve", "top_cap"),    ("ў", "у", "breve", "top_x"),
]

BASE_CHARS = (
    " \u00a0"
    "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
    "abcdefghijklmnopqrstuvwxyz"
    "ıŁłß"
    "0123456789"
    "АБВГДЕЖЗИКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ"
    "абвгдежзиклмнопрстуфхцчшщъыьэюя"
    "ЄєІіҐґӘәӨөҮүҖҗҢңҺһ"
    ".,:;!¡?¿-−–—_+= /\\|()[]{}<>«»'’‘\"“”„`~^*#%@&$€₽₴№·•…°×÷±©→←↑↓↔✓✕✗›‹✦☾"
)


def build_font(st: FontStyle):
    glyph_order = [".notdef"]
    cmap: dict[int, str] = {}
    glyf_map = {}
    metrics = {}

    # .notdef
    nd_canvas, nd_adv = draw_base("\ufffd", st)
    glyf_map[".notdef"] = nd_canvas.to_tt_glyph()
    metrics[".notdef"] = (nd_adv, 0)

    seen = set()
    for ch in BASE_CHARS:
        if ch in seen:
            continue
        seen.add(ch)
        gname = f"uni{ord(ch):04X}"
        canvas, adv = draw_base(ch, st)
        glyph_order.append(gname)
        cmap[ord(ch)] = gname
        glyf_map[gname] = canvas.to_tt_glyph()
        metrics[gname] = (adv, 0)

    for ch, base, diac, mode in COMPOSED:
        if ch in seen:
            continue
        seen.add(ch)
        gname = f"uni{ord(ch):04X}"
        canvas, adv = draw_base(base, st)
        d = draw_diacritic(diac, st.stroke, st.sq_n)
        cx = adv * 0.5
        if mode == "top_cap":
            canvas.merge(d, dx=cx, dy=st.cap_h + 62)
        elif mode == "top_x":
            canvas.merge(d, dx=cx, dy=st.x_h + 58)
        elif mode == "ogonek_r":
            dx = adv - st.sb - st.stroke * 0.5 if not st.mono_w else adv * 0.72
            canvas.merge(d, dx=dx, dy=0)
        elif mode == "cedilla":
            canvas.merge(d, dx=cx, dy=0)
        glyph_order.append(gname)
        cmap[ord(ch)] = gname
        glyf_map[gname] = canvas.to_tt_glyph()
        metrics[gname] = (adv, 0)

    fb = FontBuilder(UPM, isTTF=True)
    fb.setupGlyphOrder(glyph_order)
    fb.setupCharacterMap(cmap)
    fb.setupGlyf(glyf_map)
    fb.setupHorizontalMetrics(metrics)
    fb.setupHorizontalHeader(ascent=ASCENDER, descent=DESCENDER)
    fb.setupNameTable({
        "familyName": st.family,
        "styleName": st.subfamily,
        "uniqueFontIdentifier": f"KarrentaOS-6.3-{st.family.replace(' ', '')}-{st.subfamily}",
        "fullName": f"{st.family} {st.subfamily}",
        "version": "Version 6.300",
        "psName": f"{st.family.replace(' ', '')}-{st.subfamily}",
        "manufacturer": "KarrentaOS Type Foundry",
        "copyright": "Copyright (c) 2026 KarrentaOS",
    })
    fs_sel = 0x0020 if st.weight >= 700 else 0x0040
    fb.setupOS2(
        sTypoAscender=ASCENDER,
        sTypoDescender=DESCENDER,
        sTypoLineGap=90,
        usWinAscent=ASCENDER + 140,
        usWinDescent=abs(DESCENDER) + 30,
        sxHeight=st.x_h,
        sCapHeight=st.cap_h,
        usWeightClass=st.weight,
        fsSelection=fs_sel,
    )
    fb.setupPost(isFixedPitch=1 if st.mono_w else 0)
    fb.setupMaxp()
    fb.font["head"].macStyle = 1 if st.weight >= 700 else 0

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    ttf_tmp = OUT_DIR / (st.filename.replace(".woff", ".ttf"))
    woff_out = OUT_DIR / st.filename
    fb.font.save(str(ttf_tmp))
    fb.font.flavor = "woff"
    fb.font.save(str(woff_out))
    return ttf_tmp, woff_out, len(cmap)


def render_specimen(ttf_files: list[tuple[FontStyle, Path]]):
    from PIL import Image, ImageDraw, ImageFont

    samples = [
        ("RU", "Съешь ещё этих мягких французских булок — KarrentaOS 6.3"),
        ("EN", "The quick brown fox jumps over 123 lazy dogs!"),
        ("PL", "Zażółć gęślą jaźń — ĄĆĘŁŃÓŚŹŻ ąćęłńóśźż (Polski)"),
        ("BE", "У ігліцы ўсё ёсць — Беларуская мова Ўў Іі"),
        ("UK", "Їжак є ґанок — Українська мова Єє Іі Її Ґґ"),
        ("ES", "¡Pingüino español con ñandú y música! ¿ÁÉÍÓÚÜÑ?"),
        ("TT", "Әтәч өйдә үсә, җырлый ңаң һавада — Әә Өө Үү Җҗ Ңң Һһ"),
        ("CODE", "const kos = [0, 1, 2, 3] -> { ok: true }; // 100%"),
    ]
    W, H_IMG = 1320, 1380
    img = Image.new("RGB", (W, H_IMG), (248, 250, 255))
    draw = ImageDraw.Draw(img)
    y = 24
    for st, ttf_path in ttf_files:
        if st.weight != 400:
            continue
        f_head = ImageFont.truetype(str(ttf_path), 28)
        f_body = ImageFont.truetype(str(ttf_path), 21)
        draw.text((28, y), f"{st.family} (400 Regular)", fill=(21, 90, 203), font=f_head)
        y += 42
        for lang, line in samples:
            draw.text((34, y), f"[{lang}]  {line}", fill=(16, 24, 58), font=f_body)
            y += 32
        y += 28
    out_png = Path(__file__).resolve().parent.parent / "tests" / "_font_specimen.png"
    img.save(str(out_png))
    return out_png


def main():
    ttfs = []
    for st in STYLES:
        ttf_path, woff_path, count = build_font(st)
        ttfs.append((st, ttf_path))
        print(f"Built {woff_path.name}: {count} glyphs, {woff_path.stat().st_size:,} bytes")
    spec = render_specimen(ttfs)
    print(f"Rendered specimen: {spec}")
    # Remove temporary .ttf files (only .woff is bundled in web/assets/fonts/)
    for _, ttf_path in ttfs:
        if ttf_path.exists():
            ttf_path.unlink()


if __name__ == "__main__":
    main()
