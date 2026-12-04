# RoboSubLA website

The website of RoboSubLA, Cal State LA's RoboSub competition team. It is a single-page app built with React 19,
TypeScript and Vite, with three.js for the homepage's 3D dive. `npm run build` turns it into a folder of static files
(`dist/`) that any static host can serve.

| Page | Address | What it is |
|---|---|---|
| Home | `/` | A scroll-driven 3D dive with the vehicle (Wailord), then "Beyond the waterline", the program index and the footer. On screens under 900 px, with reduced motion, or without WebGL 2 it is a static page with the same words. |
| Vehicle | `/vehicle` | Specifications, an exploded view and the thruster layout, from renders of the 3D model. |
| Engineering | `/engineering` | A pinned, scroll-driven opening around the vehicle, then four chapters: Mechanical, Electrical, Software & autonomy, Integration. |
| Competition, Team | `/competition`, `/team` | Two simpler pages sharing one layout. |
| Not found | any other address | A "page not found" page. |

## Quick start

You need **Node.js 24** (the version in [.nvmrc](.nvmrc); `package.json` accepts 22.22+, 24.15+ or 26+) and **npm**,
which comes with Node. The project uses npm and its lockfile, [package-lock.json](package-lock.json).

```bash
nvm use        # optional: switch to the Node version in .nvmrc
npm ci         # install exactly the versions in package-lock.json
npm run dev    # start the site at http://localhost:5173, reloading as you edit
```

No configuration is needed to run, test or build the site. [.env.example](.env.example) lists the one key that only a
media tool uses (see [Regenerating media](#regenerating-media)).

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Development server at http://localhost:5173 with live reload |
| `npm run check` | Typecheck, then every test. Run this before you commit. |
| `npm test` | The tests only (Vitest). `npx vitest` keeps them running while you edit. |
| `npm run typecheck` | TypeScript only |
| `npm run build` | Typecheck, then build the site into `dist/` |
| `npm run preview` | Serve the built `dist/` at http://localhost:4173, to check a build before publishing it |

There is no lint or formatting script. Add `?debug=1` to the homepage's address to see the dive's diagnostics.

Each test sits next to the file it tests (`thing.ts` and `thing.test.ts`). Some tests check facts across files: every
image a page uses exists in `public/`, the homepage text in `index.html` matches the app's, the Engineering frames
match their manifest. If you rename or replace something, `npm run check` tells you what else needs updating.

## Where to make changes

| To change… | Edit |
|---|---|
| Homepage text, navbar links, footer | [src/content/copy.ts](src/content/copy.ts) (`HERO`, `CHAPTERS`, `BEYOND`, `PROGRAM`, `NAV_LINKS`, `FOOTER`). The Hero text is repeated in [index.html](index.html) for the loading screen; `npm run check` fails until both match. |
| Page titles, search descriptions, Competition and Team pages | [src/content/pages.ts](src/content/pages.ts) |
| Vehicle page facts, part labels and pictures | [src/pages/vehicle/vehicle.ts](src/pages/vehicle/vehicle.ts) (headings and paragraphs in [VehiclePage.tsx](src/pages/vehicle/VehiclePage.tsx)) |
| Engineering page words, pictures and hotspots | [src/pages/engineering/engineering.ts](src/pages/engineering/engineering.ts) (see [Engineering page](#engineering-page)) |
| Pictures shared by several pages | [src/content/media.ts](src/content/media.ts) |
| Photos and video | [public/media/](public/media/), one folder per page. A file at `public/media/x.webp` is served at `/media/x.webp`. |
| The 3D model | [public/models/wailord-web-clean.glb](public/models/wailord-web-clean.glb), loaded by [src/wailord/wailord.ts](src/wailord/wailord.ts) |
| Navbar markup and mobile menu | [src/components/Nav.tsx](src/components/Nav.tsx) |
| Colours, fonts, navbar and button styles for every page | [src/styles/global.css](src/styles/global.css) |
| One page's styles | the `.css` file next to that page, e.g. [src/pages/engineering/engineering.css](src/pages/engineering/engineering.css) |
| Which page each address shows | [src/routes.tsx](src/routes.tsx) |

To **replace a picture**: export it as WebP at about the same pixel size, then either keep the file name or update its
path where the picture is listed (the `.ts` files above). Update its `w` and `h` if the size changed, and its `alt` if
it shows something different. Then run `npm run check`.

## Project layout

```
index.html            the page shell (also draws the homepage's loading picture before any script runs)
public/               files served as they are: media/ (images, video), models/ (the 3D model)
src/
  main.tsx, routes.tsx  entry point; which page each address shows (in-site links open without a reload)
  content/            the site's shared words and pictures
  components/         pieces used on several pages: Nav, SiteFooter, Img, LineHeading
  lib/                small React hooks (useMediaQuery, usePageMeta)
  styles/global.css   colours, fonts, the navbar and base styles
  pages/              one folder per page: home/ (and home/scene/, the three.js dive), vehicle/, engineering/,
                      detail/ (the Competition and Team layout), notFound/
  wailord/            the 3D model's parts, finishes and headlights (used by the homepage)
tools/                scripts that make the site's media (not part of the website)
docs/vehicle/evidence.md   what is known about the vehicle and from which source
docs/design/site-mockup.webp  the approved design mockup the site follows
```

## Engineering page

All files are in [src/pages/engineering/](src/pages/engineering/).

| What | Where |
|---|---|
| Chapter list, the opening's words, each chapter's steps, hotspot positions, the Integration diagram's parts, connections and filters | [engineering.ts](src/pages/engineering/engineering.ts) (`CHAPTERS`, `BEATS`, `MECHANICAL`, `PHOTO_NOTES`, `LOOP`, `NODES`, `LINKS`, `DISCIPLINES`) |
| Chapter headings and paragraphs | [Chapters.tsx](src/pages/engineering/Chapters.tsx), [Integration.tsx](src/pages/engineering/Integration.tsx) |
| Scroll timing of the opening | [timeline.ts](src/pages/engineering/timeline.ts) (`SPANS` and the fades at its top) |
| How the opening applies that timing | [Opening.tsx](src/pages/engineering/Opening.tsx) |
| The navbar's clear and light or dark backdrop | [navBackdrop.ts](src/pages/engineering/navBackdrop.ts), styled at the top of [engineering.css](src/pages/engineering/engineering.css) |

**How the opening works.** The opening is a tall section whose inner stage sticks to the screen. Scrolling through it
gives a progress from 0 to 1, and `openingState()` in `timeline.ts` turns that one number into everything on screen:
which rendered frame of the camera move to draw, which discipline's words are shown, which highlight is lit, and where
the vehicle sits. Because it all depends on that one number, scrolling back plays it backwards, and the model, words,
chapter mark and highlights stay in step. Each discipline's words stay up until the camera leaves for the next. Its
highlight shows only while the camera is held on its view, because the highlight images are drawn for that view.
`SPANS` sets the proportions; the section's height in `engineering.css` (`.ep-open`) sets how long the whole opening
takes. `timeline.test.ts` checks these rules, so run `npm run check` after changing the timing.

**How hotspots stay on their parts.** Hotspot positions are `[left, top]` fractions (0 to 1) of their picture. Each
picture's box takes its image's own proportions, from the image's `w` and `h` in `ENGINEERING_MEDIA`, so the image is
never cropped and the fractions stay right at every width.

**Example: replacing the workshop photo.**
1. Export the new photo as WebP and save it over [public/media/engineering/workshop.webp](public/media/engineering/workshop.webp).
2. In `engineering.ts`, update `ENGINEERING_MEDIA.workshop`: its `w` and `h` to the new pixel size, and its `alt`.
3. Run `npm run dev` and open http://localhost:5173/engineering#electrical. Scroll through the three steps. Each
   numbered callout should sit on its part as the photo zooms in. If one is off, adjust that callout's `at` in
   `PHOTO_NOTES`. The same photo is the last step of Mechanical; check it there too.
4. Check a phone width as well (your browser's device toolbar), then run `npm run check`.

The CAD render and its `MECHANICAL` points work the same way.

## Before publishing: check the claims

Only publish what the team has confirmed. This includes vehicle specs and part counts, sensors, the vehicle's name,
how it was tested, and competition history or results.
[docs/vehicle/evidence.md](docs/vehicle/evidence.md) lists what each source shows and the open questions for the team.
The 3D model is an AI reconstruction, not engineering CAD, so take no measurements from it. Search the code for
`TODO(content)` for the places waiting on the team.

## Building and deploying

`npm run build` writes the whole site to `dist/` (about 14 MB): `index.html`, the JavaScript and CSS in
`dist/assets/` (their names include a content hash, so they can be cached forever) and a copy of `public/`. Check it
with `npm run preview`, then upload the contents of `dist/` to any static host.

The site has its own router, so the host must answer **every address with `index.html`**, often called a
single-page-app or "rewrite everything to index.html" setting. Without it, opening or refreshing `/vehicle` gives the
host's 404 page. For example, on Netlify add `public/_redirects` containing `/* /index.html 200`. On Vercel, add a
rewrite from `/(.*)` to `/index.html`. On GitHub Pages, copy `dist/index.html` to `dist/404.html` after building.

**No hosting is set up yet**: this repository has no deploy configuration and no CI. The
original plan named GitHub Pages or Vercel, with the domain `robosubla.org`.

## Regenerating media

None of this is needed to run or deploy the site: the outputs are already in `public/`.

- **Vehicle page images and the Engineering opening's frames**: `npm run render:vehicle` and `npm run render:engineering`.
  They need Google Chrome and Python 3 with Pillow and numpy. See [tools/vehicle-renders/README.md](tools/vehicle-renders/README.md).
- **Engineering photos and background water**: see [tools/engineering-media/README.md](tools/engineering-media/README.md).
  Regenerating the water video uses a paid API. It needs `HIGGSFIELD_API_KEY` in a `.env` file: copy `.env.example` to
  `.env`. That key is only read by that tool and is never part of the website. Never commit `.env`.
- **The 3D model** came from an AI reconstruction cleaned up in Blender. The Blender files are kept by the team, not
  in this repository. Its part names matter: [src/wailord/materials.ts](src/wailord/materials.ts) assigns finishes by name, and the model
  tests fail if a part is missing.

## Known limitations

- **Missing facts**: dimensions, mass, depth rating, materials, sensors and results are not on the site because the
  team has not documented them. The Team page has no roster yet.
- **The vehicle's look differs between pages**: some renders show blue frames (the CAD design), others light grey (the
  workshop photo). Which is current is an open question for the team.
- **Large 3D model**: `wailord-web-clean.glb` is about 7 MB uncompressed. Compressing it would help load time, but the
  homepage would then need re-checking.
- **The homepage animates only on desktop** (900 px and wider, with WebGL 2 and no reduced motion), by design.
- **Testing so far**: Chrome on macOS at desktop and phone sizes. Safari, Firefox and real phones have not been tested
  systematically.
- **Files not in this repository**: the Blender projects, raw renders, and the reference photo and CAD render
  (`references/`) that some tools read are kept by the team, not here. None of them is needed to run, build or deploy
  the site.
