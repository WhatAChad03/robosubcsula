# Engineering page media

What `/engineering` shows besides the renders (those are made by `tools/vehicle-renders`, see its README):

| File in `public/media/engineering/` | What it is | Made by |
|---|---|---|
| `cad-design.webp` | The team's CAD render, cropped | `prepare.py` (from `references/`, local only) |
| `workshop.webp` | The workshop photo of the built vehicle, cropped so no one is in it | `prepare.py` |
| `deep-loop.webm`, `deep-loop.mp4`, `deep-loop-poster.webp` | The water behind the pinned opening: **generated, illustrative**, no vehicle in it | `generate.mjs`, then `loop.sh` |

## The generated loop

`generation.json` holds every non-secret setting (model `wan/v2.6/image-to-video`, prompt, negative prompt, seed,
duration, resolution, the input still) and the request it produced. The input is the site's existing generated still
(`public/media/vehicle/deep-water-illustrative.webp`), so the two match.

```bash
node tools/engineering-media/generate.mjs   # calls Higgsfield (uses credits); writes .raw/generated.mp4
bash tools/engineering-media/loop.sh        # seamless 4 s loop, no audio, WebM + MP4 + poster
```

`generate.mjs` reads `HIGGSFIELD_API_KEY` (`KEY_ID:KEY_SECRET`) from the project's `.env`, sends it only to
`api.higgsfield.ai` (never to the upload URL), and never prints or stores it. Nothing here is part of the site's bundle.
Needs Node, Python 3 with Pillow, and ffmpeg (with libx264 and libvpx-vp9).
