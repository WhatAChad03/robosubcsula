# Wailord: what the Vehicle page can claim

An audit of the evidence behind the Vehicle page (`/vehicle`, `src/pages/vehicle/`): what each source shows, how far
it can be trusted, and what the page does with it. Original references are not modified; contradictions are recorded
here, not resolved.

## Sources

| Source | What it is | Date / version |
|---|---|---|
| `references/robosub-real-photo.jpg` (local only: `references/` is gitignored) | Photo of the built vehicle in a workshop, out of the water, on stands. 1500×1125. | No EXIF (no capture date or camera). File added 2026-09-23 (local time). |
| `references/robosub-cad-reference.png` (local only) | A render of the team's CAD design, top three-quarter view. 1137×522. | No date or version metadata. Added with the photo. |
| `public/models/wailord-web-clean.glb` | The 3D model every render on the page comes from. An **AI reconstruction** (Tripo H3.1 "generate in parts"), cleaned up in Blender. The Blender files and processing scripts are kept locally by the team, not in this repository. Not engineering CAD. No materials or textures. | File dated 2026-09-25. |
| The original website design spec, §3 (not in this repository) | The website design spec's description of the vehicle, written from the photo and the CAD render. A website document, not team engineering documentation. | 2026-09-23. |
| `src/content/copy.ts` | Site copy from the approved mockup (name, school, competition, "08 thrusters, 03 core systems"). | Current working tree. |

Neither image says which design is newer: the photo is not assumed to supersede the CAD render, or the reverse.

The model's scale is a normalization chosen during processing (the processing script sets "sub length 1.1 m"), not a
measurement, and the photo has no scale reference. **No dimension, angle or mass on the page comes from either.**

## Claims

Confidence: **high** = independent sources agree and the build shows it; **medium** = depicted consistently but not
confirmed on the build; **low / unresolved** = one source only, or sources conflict.

| Claim | Photo | CAD render | 3D model | Status | On the page |
|---|---|---|---|---|---|
| Name Wailord; AUV; built by RoboSubLA students at Cal State LA for RoboSub | – | – | – | Team copy (`copy.ts`) | Hero |
| 8 thrusters | Consistent (not all visible) | 8 | 8 | High: CAD + photo agree | Vehicle at a glance |
| 4 vertical, 4 angled horizontal | Both kinds visible | Both kinds | 1–4 vertical, 5–8 level | Medium | Vehicle at a glance; Propulsion |
| Horizontal thrusters at about 30° | – | – | ~30° | Model only (AI reconstruction) | Not stated |
| 3 pressure housings: one large, two smaller side by side | Yes | Yes | Yes | High | Vehicle at a glance |
| Housing walls clear acrylic | Clear, electronics visible | Opaque white | – | **Conflict** (photo vs CAD) | Renders show clear acrylic (provisional) |
| Electronics inside the large housing | Visible | – | – | Medium (photo) | Architecture ("keep the electronics dry") |
| End caps | Dark flanges with connectors at the inner ends; the outer end of the large housing may be clear | Grey; one with a red connector cluster | Bolted cap on the large housing | Material unresolved | Renders show dark metal (provisional) |
| 4 bulkhead plates | 4 | 4 | 4 | High | Vehicle at a glance |
| Bulkhead colour / material | Light grey or white | Blue | – | **Conflict**; the spec's "aluminum" is a guess from the photo | Renders show light grey (provisional); homepage and other pages still blue |
| Longitudinal rails | Woven carbon fibre; appears to show more tubes than four, including a lower grey tube | Threaded-looking rods | 4 rails | Material: photo; **count unresolved** | No count stated |
| Propellers blue | Yes | Light blue | – | Medium-high | Renders |
| Headlights and camera pod | Absent | Absent | Present | Model only (the spec calls them "artistic additions") | Kept in the renders; not mentioned in the copy |
| Which end is the front | Not shown | Not shown | Large housing / headlight end | Model convention only | Propulsion labels "front … as in the 3D model" |
| Thruster numbers 1–8 | – | – | Node names | Model only | Propulsion (schematic) |
| Housing count "two hulls side by side" (design spec §3) | Contradicted (three) | Contradicted | Contradicted | Spec text is wrong | Not used |
| "3 core systems" | – | – | – | Site copy, not a vehicle specification | Removed from the specifications |
| Dimensions, mass, depth rating, speed, endurance, power source, computer, sensors | – | – | – | Not documented | Not shown |

## Open questions for the team

1. Which is current: the build in the photo (grey plates, clear housings) or the CAD render (blue plates, white housings)?
2. What are the bulkhead plates and end caps made of?
3. Which end is the front?
4. How many longitudinal rails are there, and are any of the lower tubes structural?
5. Are the horizontal thrusters angled, by how much, and how are the thrusters numbered on the vehicle?
6. Does the vehicle carry headlights or a front camera pod?
7. For the specifications: length, width, height, mass, depth rating, battery/power, onboard computer and sensors.

The page shows one plain qualification of its imagery (under the hero introduction) and keeps the propulsion
diagram's schematic note; nothing else is qualified.
