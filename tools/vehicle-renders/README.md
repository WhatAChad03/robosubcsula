# Vehicle page renders

The pictures of Wailord on `/vehicle` (`public/media/vehicle/`), and the frames of `/engineering`'s pinned opening
(`public/media/engineering/sequence/`), are rendered from the 3D model (`public/models/wailord-web-clean.glb`) by
these tools:

| File | Role |
|---|---|
| `presets.json` | Every setting: the material treatment, the lighting per page, cameras, overlays, crops, output sizes, encoding |
| `render.html` | The three.js scene (materials, normal smoothing, exploded offsets, studio lighting, contact shadow, overlay masks) |
| `render.mjs` | Renders each shot in headless Chrome into `.raw/` (full-size PNGs, and the top view's thruster positions) |
| `finish.py` | Crops, resizes and encodes the assets, builds the Architecture overlays, and checks them against the page |
| `sequence.mjs` | Renders the Engineering opening (`presets.json` `sequence`): the camera eased between four held views, frame by frame, and a mask of the lit parts at each hold |
| `sequence.py` | Encodes those frames (WebP with transparency), builds each hold's lit overlay the Vehicle page's way, writes `manifest.json` |

## Reproduce

```bash
npm run render:vehicle
```

which runs `node tools/vehicle-renders/render.mjs && python3 tools/vehicle-renders/finish.py`. To try changes without
touching the site, write the assets elsewhere and compare:

```bash
node tools/vehicle-renders/render.mjs && python3 tools/vehicle-renders/finish.py --dest /tmp/vehicle-renders
```

`render.mjs --only hero` (or `exploded`, `top`) renders one shot; `finish.py` expects all of them in `.raw/`.

The Engineering opening:

```bash
node tools/vehicle-renders/sequence.mjs && python3 tools/vehicle-renders/sequence.py
```

Its frame count and timing are mirrored in `src/pages/engineering/engineering.ts` (`SEQUENCE`, `TIMELINE`); a test
checks them against `manifest.json`.

**Needs:** the project's `node_modules` (`three`, `puppeteer-core`), Google Chrome (set `CHROME_PATH` if it is not at
the macOS default), Python 3 with Pillow and numpy. A GPU-backed Chrome gives the same output run to run. Offline: no
network access, no API keys.

## What the settings mean

- **Treatment** (`presets.json` `treatment`): one finish per part, read from the workshop photo
  (`references/robosub-real-photo.jpg`, local only) and provisional; see `docs/vehicle/evidence.md`. Clear acrylic
  housing walls; the housings' own end faces (the faces pointing along the vehicle) and the two separate caps in dark
  metal.
- **Smoothing**: the model is an AI reconstruction with noisy surfaces. Normals are averaged across neighbouring faces
  that turn less than 35°, never across a sharper edge; positions are untouched, so shape and silhouette are the model's.
- **Lighting**: a built studio environment (dim room, overhead softbox, key strip, fill, rim). `pale` adds a contact
  shadow (darker where a part is closer to the floor) for the hero; `dark` doubles the rims for the navy and blue
  sections.
- **Crops**: fixed, in each shot's pixels. The page's annotations depend on them: the Architecture label points
  (`src/pages/vehicle/vehicle.ts` `PARTS`) and the Propulsion thruster positions (`THRUSTERS`). Change a camera or a
  crop and those must be updated too; `finish.py` fails until they match.
- **Overlays**: each Architecture overlay is the exploded base's own pixels where that part is in front (its mask comes
  from a render of the part alone, with everything in front of it hiding it), tinted 7% toward the site's cyan and
  outlined 3 px.

## Known quirk

The double-sided meshes (`INV` in `render.html`) take a copy of their base finish when the model loads, so the
treatment's rail, fitting and headlight-mount values reach only the single-sided ones: five of the six rail meshes, five
of the six fittings and the right headlight mount keep the base finishes. The difference is slight (all near-black or
steel). It is kept so the tools reproduce the current assets exactly; fixing it means re-rendering and reviewing them.

## Not made here

- `public/media/engineering/cad-design.webp` and `workshop.webp`: the team's CAD render and workshop photo, cropped only,
  by `tools/engineering-media/prepare.py` (from `references/`, local only).
- `public/media/vehicle/deep-water-illustrative.webp`: generated once with Higgsfield (no vehicle in it); not reproduced
  by these tools.
- `public/media/detail/` (the Competition and Team pages): earlier renders in the old blue finish, made before these
  tools; not reproduced by them.
