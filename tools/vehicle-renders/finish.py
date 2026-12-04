#!/usr/bin/env python3
"""Turn render.mjs's raw shots into the Vehicle page's assets, then check them against the page.

    python3 tools/vehicle-renders/finish.py [--dest public/media/vehicle]

Crops and resizes each shot to its fixed frame (presets.json "outputs"), encodes WebP, softens the hero's edges, builds
the Architecture selection overlays from the exploded base itself (so a selected part is the base's own pixels, with a
light cyan tint and a thin outline), then checks:
- every Architecture label point (src/pages/vehicle/vehicle.ts PARTS) lies on its own part and on no other
- the top view's thrusters land where the Propulsion diagram draws them (vehicle.ts THRUSTERS), within a pixel
- the hero's edge fade dims none of the vehicle
Needs Python 3 with Pillow and numpy. Exits non-zero if a check fails.
"""
import argparse
import json
import re
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
RAW = HERE / ".raw"
PRESETS = json.loads((HERE / "presets.json").read_text())
OUT = PRESETS["outputs"]


def fit(name, crop, size):
    """A raw shot cut to its frame and scaled to its output size (fractional frames are resampled, not rounded)."""
    im = Image.open(RAW / f"{name}.png").convert("RGBA")
    if any(v != int(v) for v in crop):
        return im.resize(tuple(size), Image.LANCZOS, box=tuple(crop))
    return im.crop(tuple(int(v) for v in crop)).resize(tuple(size), Image.LANCZOS)


def save(im, file, quality, dest):
    im.save(dest / file, "WEBP", quality=quality, method=6)
    print(f"wrote {file} {im.size[0]}x{im.size[1]} {(dest / file).stat().st_size // 1024} KB")


def edge_fade(im, px):
    """Alpha eased to nothing over the last px at every edge (no hard edge to the contact shadow)."""
    a = np.asarray(im).astype(float)
    h, w = a.shape[:2]
    ramp = np.minimum.outer(np.minimum(np.arange(h), np.arange(h)[::-1]), np.minimum(np.arange(w), np.arange(w)[::-1]))
    before = a[:, :, 3].copy()
    a[:, :, 3] *= np.clip(ramp / px, 0, 1)
    dimmed = int(((before > 200) & (a[:, :, 3] < before)).sum())
    return Image.fromarray(a.astype("uint8"), "RGBA"), dimmed


def overlay(base, mask_shot, o):
    """The base's own pixels where the part is (in front), tinted a little toward cyan, with a thin outline outside."""
    a = np.asarray(base).astype(float)
    part = np.asarray(mask_shot).astype(float)[:, :, 3] / 255
    m = np.minimum(part, a[:, :, 3] / 255)
    a[:, :, 3] = m * 255
    cyan = np.array(o["color"], float)
    a[:, :, :3] = a[:, :, :3] * (1 - o["tint"] * m[..., None]) + cyan * (o["tint"] * m[..., None])
    solid = Image.fromarray(((m > 0.25) * 255).astype("uint8"))
    grown = np.asarray(solid.filter(ImageFilter.MaxFilter(2 * o["outlinePx"] + 1))).astype(float) / 255
    ring = np.clip(grown - (m > 0.25), 0, 1)
    ring = np.asarray(Image.fromarray((ring * 255).astype("uint8")).filter(ImageFilter.GaussianBlur(0.6))).astype(float) / 255
    ra = ring * 0.95
    oa = ra + m * (1 - ra)
    out = a.copy()
    for k in range(3):
        out[:, :, k] = np.where(oa > 0, (cyan[k] * ra + a[:, :, k] * m * (1 - ra)) / np.maximum(oa, 1e-6), 0)
    out[:, :, 3] = oa * 255
    return Image.fromarray(np.clip(out, 0, 255).astype("uint8"), "RGBA")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dest", default=str(ROOT / "public" / "media" / "vehicle"), help="where the assets go")
    args = ap.parse_args()
    dest = Path(args.dest)
    dest.mkdir(parents=True, exist_ok=True)
    failures = []
    page = (ROOT / "src" / "pages" / "vehicle" / "vehicle.ts").read_text()

    # the hero
    o = OUT["hero"]
    hero, dimmed = edge_fade(fit("hero", o["crop"], o["size"]), o["edgeFade"])
    save(hero, o["file"], o["quality"], dest)
    if dimmed:
        failures.append(f"hero: the edge fade dims {dimmed} vehicle pixels (move the crop)")

    # the exploded view and its overlays
    o = OUT["exploded"]
    base = fit("exploded", o["crop"], o["size"])
    save(base, o["file"], o["quality"], dest)
    shot = next(s for s in PRESETS["shots"] if s["name"] == "exploded")
    masks = {}
    for part in shot["overlays"]:
        mask = fit(f"exploded-{part}", o["crop"], o["size"])
        masks[part] = np.asarray(mask)[:, :, 3]
        save(overlay(base, mask, o["overlay"]), o["overlay"]["file"].format(part=part), o["overlay"]["quality"], dest)
    points = {m[0]: (float(m[1]), float(m[2])) for m in re.findall(r"part\('(\w+)'.*?\[([\d.]+), ([\d.]+)\]", page)}
    for part, (x, y) in points.items():
        h, w = masks[part].shape
        X, Y = int(x * w), int(y * h)
        on = (masks[part][Y - 5:Y + 6, X - 5:X + 6] > 128).mean()
        others = [p for p in points if p != part and masks[p][Y, X] > 128]
        print(f"label point {part}: {on:.0%} on its part{', also on ' + ', '.join(others) if others else ''}")
        if on < 0.6 or others:
            failures.append(f"label point {part} is not on its own part alone")

    # the top view
    o = OUT["top"]
    save(fit("top", o["crop"], o["size"]), o["file"], o["quality"], dest)
    raw_size = Image.open(RAW / "top.png").size
    drawn = {int(m[0]): (float(m[1]), float(m[2])) for m in re.findall(r"t\((\d), \[[^\]]+\], \[[^\]]+\], \[([\d.]+), ([\d.]+)\]\)", page)}
    l, t, r, b = o["crop"]
    worst = 0
    for th in json.loads((RAW / "top.thrusters.json").read_text()):
        x = (th["at"][0] * raw_size[0] - l) / (r - l)
        y = (th["at"][1] * raw_size[1] - t) / (b - t)
        dx, dy = drawn[th["i"]]
        worst = max(worst, abs(x - dx) * o["size"][0], abs(y - dy) * o["size"][1])
    print(f"thrusters vs the Propulsion diagram: worst {worst:.2f} px")
    if worst > 1:
        failures.append(f"thrusters are {worst:.1f} px from where the diagram draws them (update vehicle.ts THRUSTERS)")

    if failures:
        print("\nFAILED:\n- " + "\n- ".join(failures))
        sys.exit(1)
    print("\nall checks passed")


if __name__ == "__main__":
    main()
