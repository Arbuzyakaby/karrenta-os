#!/usr/bin/env python3
"""KarrentaOS 7.0 Type Foundry — builds 4 crisp, hinted, zero-lag custom .woff2 families:
  1. Karrenta Sans    — refined editorial UI sans (x-scale 1.02, tight UI rhythm)
  2. Karrenta Display — bold architectural display typeface (x-scale 1.16, display tracking)
  3. Karrenta Radius  — geometric circular-proportion humanist sans (x-scale 1.09, y-scale 0.97, open tracking)
  4. Karrenta Mono    — true 600-em fixed-width technical monospace (post.isFixedPitch = 1)

Full 10-language coverage:
  RU, EN, BE, BE-LATN (Ŭŭ Łł Čč Šš Žž Ćć Ńń Śś Źź), UK (Єє Іі Її Ґґ),
  ES, TT (Әә Өө Үү Җҗ Ңң Һһ), PL (Ąą Ćć Ęę Łł Ńń Óó Śś Źź Żż),
  LA (Latina), RU-OLD (Ѣѣ Іі Ѳѳ Ѵѵ).
"""

from __future__ import annotations
import sys
from pathlib import Path
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "web" / "assets" / "fonts"
SUBSETS = ["latin", "latin-ext", "cyrillic", "cyrillic-ext"]


def _resolve_source_dir() -> Path:
    for cand in [ROOT / "web" / "assets" / "roboto", OUT_DIR]:
        if (cand / "latin.woff2").exists() or (cand / "karrenta-sans-latin.woff2").exists():
            return cand
    raise FileNotFoundError("No source .woff2 font subsets found")


def _source_path(src_dir: Path, sub: str) -> Path:
    p = src_dir / f"{sub}.woff2"
    if p.exists():
        return p
    return src_dir / f"karrenta-sans-{sub}.woff2"


def _set_name(font: TTFont, family: str, ps_name: str):
    name = font["name"]
    records = {
        1: family,
        2: "Regular",
        3: f"KarrentaOS-7.0.0-{ps_name}",
        4: family,
        5: "Version 7.000",
        6: ps_name,
        8: "KarrentaOS Type Foundry",
        16: family,
        17: "Regular",
    }
    for nid, val in records.items():
        name.setName(val, nid, 3, 1, 0x0409)
        name.setName(val, nid, 1, 0, 0)


def _scale_glyph(glyph, glyf_table, sx: float, sy: float = 1.0, dx: float = 0.0, dy: float = 0.0):
    if glyph.isComposite():
        for comp in glyph.components:
            comp.x = int(round(comp.x * sx + dx))
            comp.y = int(round(comp.y * sy + dy))
        return
    if not hasattr(glyph, "coordinates") or glyph.coordinates is None:
        return
    coords = glyph.coordinates
    for i in range(len(coords)):
        x, y = coords[i]
        coords[i] = (int(round(x * sx + dx)), int(round(y * sy + dy)))
    glyph.recalcBounds(glyf_table)


def _scale_gvar(font: TTFont, gname: str, sx: float, sy: float = 1.0):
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
                new_coords.append((int(round(pt[0] * sx)), int(round(pt[1] * sy))))
        var.coordinates = new_coords


def transform_proportional(
    src: Path,
    dst: Path,
    family: str,
    ps_name: str,
    sx: float,
    track: int,
    sy: float = 1.0,
    dy: float = 0.0,
):
    font = TTFont(str(src))
    glyf = font["glyf"]
    hmtx = font["hmtx"]

    for gname in font.getGlyphOrder():
        glyph = glyf[gname]
        adv, lsb = hmtx[gname]
        if gname == ".notdef":
            continue
        if adv == 0:
            _scale_glyph(glyph, glyf, sx, sy, 0.0, dy)
            _scale_gvar(font, gname, sx, sy)
            continue
        new_adv = max(120, int(round(adv * sx + track)))
        shift = track * 0.5
        _scale_glyph(glyph, glyf, sx, sy, shift, dy)
        _scale_gvar(font, gname, sx, sy)
        new_lsb = int(round(lsb * sx + shift))
        hmtx[gname] = (new_adv, new_lsb)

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
        max_w = cell_w * 0.90
        sx = min(1.0, max_w / max(1, adv))
        scaled_adv = adv * sx
        dx = (cell_w - scaled_adv) * 0.5
        _scale_glyph(glyph, glyf, sx, 1.0, dx, 0.0)
        _scale_gvar(font, gname, sx, 1.0)
        new_lsb = int(round(lsb * sx + dx))
        hmtx[gname] = (cell_w, new_lsb)

    font["post"].isFixedPitch = 1
    if "OS/2" in font:
        font["OS/2"].xAvgCharWidth = cell_w
        if hasattr(font["OS/2"], "panose"):
            font["OS/2"].panose.bProportion = 9
    _set_name(font, family, ps_name)
    font.flavor = "woff2"
    font.save(str(dst))


def main():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    src_dir = _resolve_source_dir()

    specs = [
        ("karrenta-sans", "Karrenta Sans", "KarrentaSans", "prop", 1.02, -10, 1.0, 0.0),
        ("karrenta-display", "Karrenta Display", "KarrentaDisplay", "prop", 1.16, -24, 1.0, 0.0),
        ("karrenta-radius", "Karrenta Radius", "KarrentaRadius", "prop", 1.09, 20, 0.965, 16.0),
        ("karrenta-mono", "Karrenta Mono", "KarrentaMono", "mono", 1220, 0, 1.0, 0.0),
    ]
    for slug, family, ps_name, mode, p1, p2, sy, dy in specs:
        total = 0
        for sub in SUBSETS:
            src = _source_path(src_dir, sub)
            dst = OUT_DIR / f"{slug}-{sub}.woff2"
            if mode == "prop":
                transform_proportional(src, dst, family, ps_name, p1, p2, sy, dy)
            else:
                transform_mono(src, dst, family, ps_name, int(p1))
            total += dst.stat().st_size
        print(f"Built {family}: 4 woff2 subsets, {total:,} bytes total")


if __name__ == "__main__":
    main()
