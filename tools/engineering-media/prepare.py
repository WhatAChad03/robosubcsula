#!/usr/bin/env python3
"""The Engineering page's two pieces of team evidence, cut from the team's own files (public/media/engineering).

    python3 tools/engineering-media/prepare.py

- cad-design.webp: the team's CAD render (references/robosub-cad-reference.png), cropped to the vehicle.
- workshop.webp: the photo of the built vehicle (references/robosub-real-photo.jpg), cropped to the vehicle so that
  no one standing around it is in the picture. The page's callouts (src/pages/engineering/engineering.ts PHOTO_NOTES)
  are positioned in this crop's frame: change the crop and move them too.

Only cropped and re-encoded, never retouched. references/ is local only (not in the repository). Needs Pillow.
"""
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "references"
DEST = ROOT / "public" / "media" / "engineering"

CROPS = {
    "cad-design.webp": ("robosub-cad-reference.png", (250, 25, 910, 495)),
    "workshop.webp": ("robosub-real-photo.jpg", (196, 330, 1262, 900)),
}


def main():
    DEST.mkdir(parents=True, exist_ok=True)
    for out, (name, box) in CROPS.items():
        im = Image.open(SRC / name).convert("RGB").crop(box)
        im.save(DEST / out, "WEBP", quality=84, method=6)
        print(f"wrote {out} {im.size[0]}x{im.size[1]} {(DEST / out).stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
