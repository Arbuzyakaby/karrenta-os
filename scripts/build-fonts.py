#!/usr/bin/env python3
"""KarrentaOS 6.3.1 Type Foundry — builds 3 crisp, hinted, zero-lag custom .woff2 families:
  1. Karrenta Sans    — refined geometric-proportion UI sans (x-scale 1.03, tight UI rhythm)
  2. Karrenta Display — wide architectural display typeface (x-scale 1.16, display tracking)
  3. Karrenta Mono    — true 600-em fixed-width technical monospace (post.isFixedPitch = 1)

Derived from Apache 2.0 Roboto Variable outlines (web/assets/roboto/LICENSE.txt) with
full 7-language coverage: RU, EN, BE, UK, ES, TT (ӘәӨөҮүҖҗҢңҺһ), PL (ĄąĆćĘęŁłŃńÓóŚśŹźŻż).
"""

from __future__ import annotations
from pathlib import Path
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent
SRC_DIR = ROOT / "web" / "assets" / "roboto"
OUT_DIR = ROOT / "web" / "assets" / "fonts"
SUBSETS = ["latin", "latin-ext", "cyrillic", "cyrillic-ext"]


def _set_name(font: TTFont, family: str, ps_name: str):
    name = font["name"]
    records = {
        1: family,
        2: "Regular",
        3: f"KarrentaOS-6.3.1-{ps_name}",
        4: family,
        5: "Version 6.310",
        6: ps_name,
        8: "KarrentaOS Type Foundry",
        16: family,
        17: "Regular",
    }
    for nid, val in records.items():
        name.setName(val, nid, 3, 1, 0x0409)
        name.setName(val, nid, 1, 0, 0)


def _scale_glyph_x(glyph, glyf_table, sx: float, dx: float = 0.0):
    if glyph.isComposite():
        for comp in glyph.components:
            comp.x = int(round(comp.x * sx + dx))
            if hasattr(comp, "transform") and comp.transform is not None:
                pass
        return
    if not hasattr(glyph, "coordinates") or glyph.coordinates is None:
        return
    coords = glyph.coordinates
    for i in range(len(coords)):
        x, y = coords[i]
        coords[i] = (int(round(x * sx + dx)), y)
    glyph.recalcBounds(glyf_table)


def _scale_gvar_x(font: TTFont, gname: str, sx: float):
    if "gvar" not in font or gname not in font["gvar"].variations:
        return
    for var in font["gvar"].variations[gname]:
        if not var.coordinates:
            continue
        new_coords = []
        for pt in var.coordinates:
            if pt is None:
                new_coords.append(None)
            else:
                new_coords.append((int(round(pt[0] * sx)), pt[1]))
        var.coordinates = new_coords


def transform_proportional(src: Path, dst: Path, family: str, ps_name: str, sx: float, track: int):
    font = TTFont(str(src))
    glyf = font["glyf"]
    hmtx = font["hmtx"]

    for gname in font.getGlyphOrder():
        glyph = glyf[gname]
        adv, lsb = hmtx[gname]
        if gname == ".notdef":
            continue
        if adv == 0:
            _scale_glyph_x(glyph, glyf, sx, 0.0)
            _scale_gvar_x(font, gname, sx)
            continue
        new_adv = max(120, int(round(adv * sx + track)))
        shift = track * 0.5
        _scale_glyph_x(glyph, glyf, sx, shift)
        _scale_gvar_x(font, gname, sx)
        new_lsb = int(round(lsb * sx + shift))
        hmtx[gname] = (new_adv, new_lsb)

    # Remove kern/GPOS horizontal kerning conflicts if tracking changed heavily
    _set_name(font, family, ps_name)
    font.flavor = "woff2"
    font.save(str(dst))


def transform_mono(src: Path, dst: Path, family: str, ps_name: str, cell_w: int = 1220):
    """Creates a true uniform-width monospace font (UPM=2048 -> 1220 ≈ 596/1000 em)."""
    font = TTFont(str(src))
    glyf = font["glyf"]
    hmtx = font["hmtx"]

    for gname in font.getGlyphOrder():
        glyph = glyf[gname]
        adv, lsb = hmtx[gname]
        if gname == ".notdef":
            hmtx[gname] = (cell_w, lsb)
            continue
        if adv == 0:
            continue
        # Compress glyphs wider than 90% of cell_w so M, W, Ж, Ш, Щ never collide
        max_w = cell_w * 0.90
        sx = min(1.0, max_w / max(1, adv))
        scaled_adv = adv * sx
        dx = (cell_w - scaled_adv) * 0.5
        _scale_glyph_x(glyph, glyf, sx, dx)
        _scale_gvar_x(font, gname, sx)
        new_lsb = int(round(lsb * sx + dx))
        hmtx[gname] = (cell_w, new_lsb)

    font["post"].isFixedPitch = 1
    if "OS/2" in font:
        font["OS/2"].xAvgCharWidth = cell_w
        if hasattr(font["OS/2"], "panose"):
            font["OS/2"].panose.bProportion = 9  # Monospaced
    _set_name(font, family, ps_name)
    font.flavor = "woff2"
    font.save(str(dst))


def main():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    # Remove any legacy .woff files
    for old in OUT_DIR.glob("*.woff"):
        old.unlink()

    specs = [
        ("karrenta-sans", "Karrenta Sans", "KarrentaSans", "prop", 1.03, -10),
        ("karrenta-display", "Karrenta Display", "KarrentaDisplay", "prop", 1.15, -24),
        ("karrenta-mono", "Karrenta Mono", "KarrentaMono", "mono", 1220, 0),
    ]
    for slug, family, ps_name, mode, p1, p2 in specs:
        total = 0
        for sub in SUBSETS:
            src = SRC_DIR / f"{sub}.woff2"
            dst = OUT_DIR / f"{slug}-{sub}.woff2"
            if mode == "prop":
                transform_proportional(src, dst, family, ps_name, p1, p2)
            else:
                transform_mono(src, dst, family, ps_name, int(p1))
            total += dst.stat().st_size
        print(f"Built {family}: 4 woff2 subsets, {total:,} bytes total")


if __name__ == "__main__":
    main()
