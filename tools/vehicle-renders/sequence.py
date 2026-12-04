#!/usr/bin/env python3
"""Finish the Engineering page's opening sequence (sequence.mjs's raw frames) into public/media/engineering/sequence.

    python3 tools/vehicle-renders/sequence.py [--dest public/media/engineering/sequence]

Writes every frame as WebP with transparency (f000.webp ...), and for each lit hold an overlay of the lit parts (the
frame's own pixels, tinted toward the site's cyan and outlined, as on the Vehicle page), plus manifest.json for the page.
"""
import argparse
import json
import sys
from pathlib import Path

from PIL import Image

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from finish import overlay  # noqa: E402  (the Vehicle page's overlay, unchanged)

ROOT = HERE.parents[1]
RAW = HERE / ".raw" / "seq"
SEQ = json.loads((HERE / "presets.json").read_text())["sequence"]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dest", default=str(ROOT / "public" / "media" / "engineering" / "sequence"))
    dest = Path(ap.parse_args().dest)
    dest.mkdir(parents=True, exist_ok=True)
    o = SEQ["output"]
    frames = sorted(RAW.glob("f*.png"))
    total = 0
    for f in frames:
        out = dest / f"{f.stem}.webp"
        Image.open(f).convert("RGBA").save(out, "WEBP", quality=o["quality"], method=6)
        total += out.stat().st_size
    holds = []
    for k, key in enumerate(SEQ["keys"]):
        if not key.get("lit"):
            holds.append({"name": key["name"], "frame": k * SEQ["framesPerMove"]})
            continue
        frame = k * SEQ["framesPerMove"]
        base = Image.open(RAW / f"f{frame:03d}.png").convert("RGBA")
        mask = Image.open(RAW / f"mask-{key['name']}.png").convert("RGBA")
        lit = overlay(base, mask, {"tint": o["tint"], "outlinePx": o["outlinePx"], "color": o["color"]})
        out = dest / f"lit-{key['name']}.webp"
        lit.save(out, "WEBP", quality=o["overlayQuality"], method=6)
        total += out.stat().st_size
        holds.append({"name": key["name"], "frame": frame, "lit": f"lit-{key['name']}.webp"})
    w, h = SEQ["size"]
    manifest = {"frames": len(frames), "size": [w, h], "framesPerMove": SEQ["framesPerMove"], "holds": holds}
    (dest / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
    print(f"wrote {len(frames)} frames and {sum(1 for x in holds if 'lit' in x)} overlays, {total // 1024} KB in all")


if __name__ == "__main__":
    main()
