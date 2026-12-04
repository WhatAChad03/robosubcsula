import { act, render } from '@testing-library/react'
import fs from 'fs'
import { BOOT_COPY_ID, BOOT_TONES, FADE_MS, FADE_SPARE_MS, toneAt } from './bootPoster'
import { NAV_SWITCH } from './heroCopy'
import path from 'path'
import { afterEach, describe, expect, it, vi } from 'vitest'

const scene = vi.hoisted(() => ({
  created: 0,
  motion: 0,
  disposed: 0,
  loaded: 0,
  pointer: [] as [number, number][],
  firstFrame: null as null | (() => void),
  frame: null as null | ((l: { rawScroll: number; visual: number; lens: number; beams: number; wet: number; topWet?: number }) => void),
  strips: [] as [number, number][],
  targets: [] as unknown[],
  ends: [] as (number | null)[],
  statsRead: 0,
  failure: null as null | ((reason: string, error?: unknown) => void),
  createError: null as null | Error,
  loadError: null as null | Error,
}))
const gl = vi.hoisted(() => ({ ok: true }))
vi.mock('./scene/webglSupport', () => ({ supportsWebGL2: () => gl.ok }))

vi.mock('./scene/waterScene', () => ({
  WaterScene: class {
    constructor() {
      if (scene.createError) throw scene.createError
      scene.created++
    }
    onFailure(cb: (reason: string, error?: unknown) => void) { scene.failure = cb }
    onFirstFrame(cb: () => void) { scene.firstFrame = cb }
    onFrame(cb: (l: { rawScroll: number; visual: number; lens: number; beams: number; wet: number; topWet?: number }) => void) { scene.frame = cb }
    setTopStrip(y0: number, y1: number) { scene.strips.push([y0, y1]) }
    setCopyTargets(t: unknown) { scene.targets.push(t) }
    setScrollEnd(px: number | null) { scene.ends.push(px) }
    load() { scene.loaded++; return scene.loadError ? Promise.reject(scene.loadError) : Promise.resolve() }
    startLoop() {}
    resize() {}
    setPointer(x: number, y: number) { scene.pointer.push([x, y]) }
    clearPointer() {}
    stats() {
      scene.statsRead++
      return {
        fps: 60, p50: 16.7, p95: 17, max: 18, long: 0, drawCalls: 51, triangles: 950000, geometries: 20, textures: 3, programs: 9,
        meshes: 22, dpr: 1.5, canvas: [2160, 1350], gpu: 'test', model: { bytes: 7225744, loadMs: 300, triangles: 388647, meshesInFile: 51 },
        progress: 0, cpu: { p50: 1.2, p95: 2 }, phase: 'above', reflection: true, cameraY: 0.16,
      }
    }
    startMotion() { scene.motion++ }
    dispose() { scene.disposed++ }
  },
}))

function setWidth(width: number, reducedMotion = false) {
  vi.stubGlobal('matchMedia', (q: string) => {
    const min = /min-width:\s*(\d+)px/.exec(q)
    const matches = min ? width >= Number(min[1]) : /prefers-reduced-motion:\s*reduce/.test(q) ? reducedMotion : false
    return { matches, media: q, addEventListener() {}, removeEventListener() {} }
  })
}

/** The page's address (the diagnostics show only with ?debug=1). */
function setUrl(search: string) {
  window.history.replaceState({}, '', `/realtime-water-test${search}`)
}

afterEach(() => {
  setUrl('')
  document.documentElement.removeAttribute('data-boot')
  document.documentElement.removeAttribute('data-live')
  vi.useRealTimers()
  vi.unstubAllGlobals()
  Object.assign(scene, { created: 0, motion: 0, disposed: 0, loaded: 0, pointer: [], firstFrame: null, frame: null, strips: [], targets: [], ends: [], statsRead: 0, failure: null, createError: null, loadError: null })
  gl.ok = true
  vi.restoreAllMocks()
})

describe('the animated homepage', () => {
  it('below 900px, and with reduced motion at any width, shows the static page (poster and chapters, no 3D canvas)', async () => {
    for (const [width, reduced] of [[820, false], [390, false], [390, true], [1440, true]] as const) {
      setWidth(width, reduced)
      const { default: Page } = await import('./HomePage')
      const { container, unmount } = render(<Page />)
      expect(container.querySelector('.rw-static'), `${width} ${reduced}`).toBeTruthy()
      expect(container.querySelector('canvas')).toBeNull()
      expect(container.querySelector('video')).toBeNull()
      expect(container.querySelector('.journey-static__poster img')?.getAttribute('src')).toBe('/media/wailord-scroll-poster.webp')
      // never the animated homepage's loading picture
      expect(document.documentElement.hasAttribute('data-boot')).toBe(false)
      unmount()
    }
    expect(scene.created).toBe(0)
  })

  it("the static page has the desktop dive's chapters, in its order, from the shared content, with their CTAs and the team's figures", async () => {
    setWidth(390)
    const { default: Page } = await import('./HomePage')
    const { container, unmount } = render(<Page />)
    // the navbar: the site's, to the four detail pages, none of them marked current on the homepage
    expect([...container.querySelectorAll('.nav__links a')].map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['Vehicle', '/vehicle'], ['Engineering', '/engineering'], ['Competition', '/competition'], ['Team', '/team'],
    ])
    expect(container.querySelectorAll('[aria-current]')).toHaveLength(0)
    expect(container.querySelector('.nav__brand')?.getAttribute('href')).toBe('/')
    expect(container.querySelector('#top')).toBeTruthy()
    const hero = container.querySelector('.hero__copy')!
    expect([...hero.querySelectorAll('a')].map((a) => [a.textContent, a.getAttribute('href')])).toEqual([['Explore the vehicle', '/vehicle'], ['Our engineering →', '/engineering']])
    // (the chapters; the sections after them, Beyond the waterline and the program index, have their own tests)
    const sections = [...container.querySelectorAll<HTMLElement>('main section[id]:not(#beyond):not(#program)')]
    expect(sections.map((s) => [s.id, s.querySelector('.eyebrow')?.textContent, s.querySelector('h2')?.getAttribute('aria-label')])).toEqual([
      ['vehicle', '01 • The vehicle', 'Designed. Built. Tested.'],
      ['engineering', '02 • Integration', 'Control in every direction.'],
      ['competition', '03 • Deep water', 'When visibility ends, autonomy begins.'],
      ['team', '04 • The team', 'Built by students. Driven by purpose.'],
    ])
    for (const s of sections) expect(s.tabIndex).toBe(-1)
    expect(sections.map((s) => [...s.querySelectorAll('a')].map((a) => [a.textContent, a.getAttribute('href')]))).toEqual([
      [['Explore the systems →', '/vehicle']],
      [['How we build →', '/engineering']],
      [['See the mission →', '/competition']],
      [['Meet the team →', '/team']],
    ])
    expect([...sections[3].querySelectorAll('.rw-figure')].map((f) => [f.querySelector('dd')?.textContent, f.querySelector('dt')?.textContent])).toEqual([
      ['08', 'Thrusters'], ['03', 'Core systems'], ['01', 'Autonomous vehicle'],
    ])
    unmount()
  })

  it("composes the static page's Hero like the dive's from 900px: the poster as a full first screen, the copy over its clear left side", async () => {
    setWidth(1440, true)
    const { default: Page } = await import('./HomePage')
    const { container, unmount } = render(<Page />)
    const hero = container.querySelector('.rw-static__hero')!
    expect(hero.tagName).toBe('SECTION')
    expect(hero.previousElementSibling?.id).toBe('top') // the poster, just before it, as before
    expect(container.querySelectorAll('.rw-static__hero')).toHaveLength(1)
    unmount()
    const css = fs.readFileSync(path.resolve(__dirname, 'home.css'), 'utf8')
    const wide = css.slice(css.indexOf('@media (min-width: 900px) {'))
    expect(wide.length).toBeLessThan(css.length) // a desktop-only block: the stacked page below 900px is untouched
    const rule = (sel: string) => wide.match(new RegExp(`${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`))?.[1] ?? ''
    // the poster fills the first screen behind the Hero copy, whole across the width (so the sub is never cropped, nor
    // pushed under the copy on a squarer screen), sitting on the sea, the sky continued above it in its own colours;
    // covering only on screens wider than it is
    expect(rule('.rw-static .journey-static__poster')).toMatch(/position:\s*absolute/)
    expect(rule('.rw-static .journey-static__poster')).toMatch(/height:\s*100svh/)
    expect(rule('.rw-static .journey-static__poster')).toMatch(/background:\s*linear-gradient\(90deg, #a6c3e2, #b1d5f6\)/)
    expect(rule('.rw-static .journey-static__poster img')).toMatch(/object-fit:\s*contain/)
    expect(rule('.rw-static .journey-static__poster img')).toMatch(/object-position:\s*center bottom/)
    expect(wide).toMatch(/@media \(min-width: 900px\) and \(min-aspect-ratio: 16\/9\) \{\s*\.rw-static \.journey-static__poster img \{ object-fit: cover; object-position: center; \}/)
    // the copy where the dive's Hero has it (160px down, at the gutter, in its column), in its type and ink colours
    const h = rule('.rw-static .rw-static__hero')
    expect(h).toMatch(/min-height:\s*100svh/)
    expect(h).toMatch(/padding:\s*160px var\(--gutter\)/)
    expect(rule('.rw-static .rw-static__hero .hero__copy')).toMatch(/width:\s*min\(40vw, 760px\)/)
    expect(rule('.rw-static .rw-static__hero .hero__title')).toMatch(/font-size:\s*clamp\(32px, 3\.3vw, 64px\)/)
    expect(rule('.rw-static .rw-static__hero .hero__title')).toMatch(/color:\s*var\(--ink\)/)
    expect(rule('.rw-static .rw-static__hero .btn')).toMatch(/background:\s*var\(--ink\)/)
    expect(wide).not.toMatch(/animation|transition|parallax|background-attachment:\s*fixed/)
  })

  it('by default shows only the scene: no statistics, progress readout, text-safe boxes or placeholder copy', async () => {
    vi.useFakeTimers()
    setWidth(1440)
    const { default: Page } = await import('./HomePage')
    const { container, unmount } = render(<Page />)
    await act(async () => { await vi.advanceTimersByTimeAsync(600) })
    act(() => scene.frame!({ rawScroll: 0.75, visual: 0.69, lens: 0.12, beams: 0.12, wet: 0.25 }))
    expect(container.querySelectorAll('canvas')).toHaveLength(1)
    for (const sel of ['.rw-stats', '.rw-lamp', '.rw-safe', '.rw-safe__label', '.rw-safe__note']) expect(container.querySelector(sel), sel).toBeNull()
    expect(container.querySelectorAll('.rw-stage')).toHaveLength(5) // the five screens of scroll are still there
    unmount()
  })

  it('on desktop with ?debug=1: one persistent canvas, the sub loaded once, five alternating text-safe areas, no video', async () => {
    setUrl('?debug=1')
    setWidth(1440)
    const { default: Page } = await import('./HomePage')
    const { container, unmount } = render(<Page />)
    await act(async () => {})
    expect(container.querySelectorAll('canvas')).toHaveLength(1)
    expect(scene.created).toBe(1)
    expect(scene.loaded).toBe(1)
    const safe = [...container.querySelectorAll('.rw-safe')]
    expect(safe.map((s) => s.getAttribute('data-side'))).toEqual(['left', 'right', 'left', 'right', 'left'])
    expect(container.querySelector('video')).toBeNull()
    unmount()
    expect(scene.disposed).toBe(1)
  })

  it('keeps the loading picture over the hidden canvas until the first complete frame, then fades it and clears it', async () => {
    vi.useFakeTimers()
    setWidth(1920)
    // index.html's first-paint copy of the Hero and the navbar, up until the page's own are in (the same commit)
    const layer = Object.assign(document.createElement('div'), { id: BOOT_COPY_ID })
    document.body.append(layer)
    const { default: Page } = await import('./HomePage')
    const { container, unmount } = render(<Page />)
    const html = document.documentElement
    expect(layer.isConnected).toBe(false)
    // the picture is up (index.html's on a load; the page's own here, as after a link from another page): the canvas
    // under it hidden, nothing of React's own over it (one picture, one navbar, one Hero copy)
    expect(html.getAttribute('data-boot')).toBe('poster')
    expect(html.hasAttribute('data-live')).toBe(false)
    expect(container.querySelectorAll('canvas')).toHaveLength(1)
    expect(container.querySelectorAll('.rw-poster, img')).toHaveLength(0)
    expect(container.querySelectorAll('header.nav, .rw-hero')).toHaveLength(2)
    await act(async () => { await vi.advanceTimersByTimeAsync(3000) })
    expect(html.getAttribute('data-boot')).toBe('poster') // loading takes as long as it takes
    expect(html.hasAttribute('data-live')).toBe(false)
    // the scene's first complete frame is on screen: the canvas shows, the picture fades (FADE_MS), the scene still
    await act(async () => { scene.firstFrame!() })
    expect(html.hasAttribute('data-live')).toBe(true)
    expect(html.getAttribute('data-boot')).toBe('poster')
    expect(scene.motion).toBe(0)
    await act(async () => { await vi.advanceTimersByTimeAsync(FADE_MS + 60) })
    // (no transitionend here, jsdom draws nothing: the fallback, just after the fade's own time)
    expect(scene.motion).toBe(0)
    expect(html.getAttribute('data-boot')).toBe('poster')
    await act(async () => { await vi.advanceTimersByTimeAsync(FADE_SPARE_MS) })
    // the picture gone, then the scene starts moving
    expect(scene.motion).toBe(1)
    expect(html.hasAttribute('data-boot')).toBe(false)
    expect(html.hasAttribute('data-live')).toBe(false)
    expect(container.querySelector('canvas')).toBeTruthy()
    unmount()
  })

  it('with ?debug=1 shows live performance statistics, including the water phase', async () => {
    setUrl('?debug=1')
    vi.useFakeTimers()
    setWidth(1920)
    const { default: Page } = await import('./HomePage')
    const { container } = render(<Page />)
    await act(async () => { await vi.advanceTimersByTimeAsync(600) })
    const text = container.querySelector('.rw-stats')?.textContent ?? ''
    expect(text).toMatch(/60 fps/)
    expect(text).toMatch(/draw calls\s*51/)
    expect(text).toMatch(/phase above\s+reflection on/)
  })

  it('with ?debug=1 shows the raw scroll, the visual progress (two decimals), the lens wetness and the flashlight intensity of every drawn frame', async () => {
    setUrl('?debug=1')
    vi.useFakeTimers()
    setWidth(1920)
    const { default: Page } = await import('./HomePage')
    const { container } = render(<Page />)
    await act(async () => {})
    const line = () => container.querySelector('.rw-lamp')?.textContent ?? ''
    act(() => scene.frame!({ rawScroll: 0.75, visual: 0.69, lens: 0.12, beams: 0.12, wet: 0.25 }))
    expect(line()).toBe('raw scroll 75.00%   visual 69.00%   wetness 0.250   flashlight lens 0.120  beams 0.120')
    act(() => scene.frame!({ rawScroll: 0.75, visual: 0.68, lens: 0, beams: 0, wet: 0 })) // the very next frame, no timer in between
    expect(line()).toBe('raw scroll 75.00%   visual 68.00%   wetness 0.000   flashlight lens 0.000  beams 0.000')
  })

  it('shows the navbar and the Hero copy over the full-screen canvas, with or without ?debug=1', async () => {
    for (const q of ['', '?debug=1']) {
      setUrl(q)
      setWidth(1440)
      const { default: Page } = await import('./HomePage')
      const { container, unmount } = render(<Page />)
      await act(async () => {})
      const nav = container.querySelector('header.nav')!
      expect(nav.querySelector('.nav__brand')?.textContent).toBe('ROBOSUBLA')
      // the site's navbar (shown in capitals: VEHICLE, ENGINEERING, COMPETITION, TEAM), to the detail pages, none marked
      expect([...nav.querySelectorAll('.nav__links a')].map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
        ['Vehicle', '/vehicle'], ['Engineering', '/engineering'], ['Competition', '/competition'], ['Team', '/team'],
      ])
      expect(nav.querySelector('.nav__brand')?.getAttribute('href')).toBe('/')
      expect(nav.querySelectorAll('[aria-current]')).toHaveLength(0)
      expect(fs.readFileSync(path.resolve(__dirname, '../../styles/global.css'), 'utf8')).toMatch(/\.nav__links a \{[^}]*text-transform: uppercase/)
      const hero = container.querySelector('.rw-hero')!
      expect(hero.querySelector('.eyebrow')?.textContent).toBe('CAL STATE LA • ROBOSUB COMPETITION TEAM')
      expect([...hero.querySelectorAll('h1 .rw-hero__line')].map((l) => l.textContent)).toEqual(['ENGINEERING', 'AUTONOMY BENEATH', 'THE SURFACE.'])
      expect(hero.querySelector('.hero__body')?.textContent).toBe('RoboSubLA designs, builds and tests autonomous underwater vehicles at Cal State LA.')
      expect(hero.querySelector('.btn')?.textContent).toBe('EXPLORE THE VEHICLE')
      expect(hero.querySelector('.link-arrow')?.textContent).toBe('OUR ENGINEERING →')
      expect(container.querySelectorAll('canvas')).toHaveLength(1)
      unmount()
    }
  })

  it('fades the Hero copy out from the visual progress and colours the navbar from the drawn frame (the strip behind it under the waterline), never the raw scroll', async () => {
    setWidth(1440)
    const { default: Page } = await import('./HomePage')
    const { container, unmount } = render(<Page />)
    await act(async () => {})
    const hero = container.querySelector<HTMLElement>('.rw-hero')!
    const nav = container.querySelector<HTMLElement>('header.nav')!
    // the scroll has jumped far ahead, but the visual progress is still at the Hero: fully shown, dark navbar
    act(() => scene.frame!({ rawScroll: 0.9, visual: 0, lens: 0, beams: 0, wet: 0 }))
    expect(hero.style.opacity).toBe('1')
    expect(hero.style.visibility).not.toBe('hidden')
    expect(nav.style.color).toBe('rgb(12, 34, 80)')
    // half way through the fade
    act(() => scene.frame!({ rawScroll: 0.9, visual: 0.035, lens: 0, beams: 0, wet: 0 }))
    expect(Number(hero.style.opacity)).toBeGreaterThan(0.2)
    expect(Number(hero.style.opacity)).toBeLessThan(0.8)
    expect(hero.style.transform).toMatch(/translateY\(-\d/)
    // gone once the sub is diving, even with the scroll back at the top
    act(() => scene.frame!({ rawScroll: 0, visual: 0.07, lens: 0, beams: 0, wet: 0 }))
    expect(hero.style.opacity).toBe('0')
    expect(hero.style.visibility).toBe('hidden')
    // the navbar follows the wetness of the frame, not its visual progress: still dry, still navy
    act(() => scene.frame!({ rawScroll: 0, visual: 0.2, lens: 0, beams: 0, wet: 0 }))
    expect(nav.style.color).toBe('rgb(12, 34, 80)')
    // the scene is told which rows of the picture the navbar's letters sit over
    expect(scene.strips.length).toBeGreaterThan(0)
    // through the crossing: solid navy until enough of the strip behind the letters is under the waterline, solid
    // white from then on, the same on the way back up; the global wetness alone never switches it
    act(() => scene.frame!({ rawScroll: 0, visual: 0.108, lens: 0, beams: 0, wet: 0.9, topWet: NAV_SWITCH - 0.01 }))
    expect(nav.style.color).toBe('rgb(12, 34, 80)')
    act(() => scene.frame!({ rawScroll: 0, visual: 0.108, lens: 0, beams: 0, wet: 0.5, topWet: NAV_SWITCH }))
    expect(nav.style.color).toBe('rgb(244, 248, 255)')
    act(() => scene.frame!({ rawScroll: 0, visual: 0.2, lens: 0, beams: 0, wet: 1, topWet: 1 }))
    expect(nav.style.color).toBe('rgb(244, 248, 255)')
    act(() => scene.frame!({ rawScroll: 0, visual: 0.108, lens: 0, beams: 0, wet: 0.9, topWet: NAV_SWITCH - 0.01 }))
    expect(nav.style.color).toBe('rgb(12, 34, 80)')
    expect(nav.style.textShadow).toBe('')
    expect(nav.style.webkitTextStroke ?? '').toBe('')
    unmount()
  })

  it('lets nothing delay the navbar colour or draw around it: no CSS transition, outline, shadow or backdrop', () => {
    const css = fs.readFileSync(path.resolve(__dirname, 'home.css'), 'utf8')
    expect(css).toMatch(/\.rw-nav\s*\{[^}]*transition:\s*none/)
    const rule = css.match(/\.rw-nav\s*\{[^}]*\}/)![0]
    expect(rule).not.toMatch(/shadow|stroke|outline|backdrop|filter/)
    expect(rule).toMatch(/background:\s*transparent/)
  })

  it('places the Stage 4 copy far right, inside the beams, as approved, with a hairline dark text edge and no panel', () => {
    const css = fs.readFileSync(path.resolve(__dirname, 'home.css'), 'utf8')
    const rule = css.match(/\.rw-copy\[data-stage='4'\]\s*\{[^}]*\}/)![0]
    expect(rule).toMatch(/left:\s*72\.5vw/)
    expect(rule).toMatch(/width:\s*min\(25\.5vw, 520px\)/)
    expect(rule).toMatch(/padding-top:\s*27vh/)
    expect(rule).not.toMatch(/background|border|box-shadow|backdrop/)
    const edge = css.match(/\.rw-copy\[data-stage='4'\] \.link-arrow\s*\{([^}]*)\}/)![1]
    expect(edge).toMatch(/text-shadow:\s*0 0 1px rgba\(2, 8, 20, 0\.55\), 0 1px 6px rgba\(2, 8, 20, 0\.3\)/)
  })

  it("gives the static page's navbar (only) an opaque navy background with light text, open or closed, and no glass", () => {
    const css = fs.readFileSync(path.resolve(__dirname, 'home.css'), 'utf8')
    const rule = css.match(/\.rw-static \.nav,[^{]*\{[^}]*\}/)![0]
    for (const sel of ['.rw-static .nav', '.rw-static .nav.nav--on-light', '.rw-static .nav--open .nav__links']) {
      expect(rule).toContain(sel)
    }
    expect(rule).toMatch(/background:\s*var\(--navy-950\)/)
    expect(rule).toMatch(/color:\s*var\(--white\)/)
    expect(rule).not.toMatch(/rgba|gradient|backdrop|filter|opacity|shadow/)
    // the realtime page's navbar stays transparent over the canvas
    expect(css.match(/\.rw-nav\s*\{[^}]*\}/)![0]).toMatch(/background:\s*transparent/)
  })

  it("shows the homepage's Vehicle copy for Stage 2 on the right, from the visual progress only, hidden outside its range", async () => {
    setWidth(1440)
    const { default: Page } = await import('./HomePage')
    const { container, unmount } = render(<Page />)
    await act(async () => {})
    const s2 = container.querySelector<HTMLElement>('[data-chapter="vehicle"]')!
    expect(s2.getAttribute('data-side')).toBe('right')
    expect(s2.querySelector('.eyebrow')?.textContent).toBe('01 • The vehicle')
    expect([...s2.querySelectorAll('h2 .rw-copy__line')].map((l) => l.textContent)).toEqual(['Designed.', 'Built.', 'Tested.'])
    expect(s2.querySelector('.rw-copy__body')?.textContent).toBe('A student-built autonomous vehicle shaped by iteration, integration and time in the water.')
    expect(s2.querySelector('.link-arrow')?.textContent).toBe('Explore the systems →')
    // hidden (and out of the tab order) before any frame and at the Hero
    expect(s2.style.visibility).toBe('hidden')
    act(() => scene.frame!({ rawScroll: 0.25, visual: 0, lens: 0, beams: 0, wet: 0 })) // the scroll is at Stage 2, the visual progress is not
    expect(s2.style.visibility).toBe('hidden')
    expect(s2.style.opacity).toBe('0')
    act(() => scene.frame!({ rawScroll: 0, visual: 0.25, lens: 0, beams: 0, wet: 0 })) // resting at Stage 2
    expect(s2.style.opacity).toBe('1')
    expect(s2.style.visibility).toBe('visible')
    expect(s2.style.transform).toBe('translateY(0px)')
    act(() => scene.frame!({ rawScroll: 0.25, visual: 0.3, lens: 0, beams: 0, wet: 0 })) // Stage 2 → 3 under way
    expect(s2.style.visibility).toBe('hidden')
    unmount()
  })

  it("shows the content's Integration copy for Stage 3 on the left, revealed part by part from the visual progress only", async () => {
    setWidth(1440)
    const { default: Page } = await import('./HomePage')
    const { container, unmount } = render(<Page />)
    await act(async () => {})
    const s3 = container.querySelector<HTMLElement>('[data-chapter="engineering"]')!
    expect(s3.getAttribute('data-side')).toBe('left')
    expect(s3.classList.contains('rw-copy')).toBe(true)
    expect(s3.querySelector('.eyebrow')?.textContent).toBe('02 • Integration')
    expect([...s3.querySelectorAll('h2 .rw-copy__line')].map((l) => l.textContent)).toEqual(['Control', 'in every', 'direction.'])
    const words = [...s3.querySelectorAll<HTMLElement>('h2 .rw-word')]
    expect(words.map((w) => w.textContent)).toEqual(['Control', 'in', 'every', 'direction.'])
    expect(s3.querySelector('.rw-copy__body')?.textContent).toBe('Mechanical, electrical and software systems work together through every stage of the dive.')
    const cta = s3.querySelector<HTMLAnchorElement>('.link-arrow')!
    expect(cta.textContent).toBe('How we build →')
    expect(cta.getAttribute('href')).toBe('/engineering')
    const label = s3.querySelector<HTMLElement>('.eyebrow')!
    const body = s3.querySelector<HTMLElement>('.rw-copy__body')!
    // hidden (and out of the tab order) before any frame, at Stage 2, and whatever the raw scroll says
    expect(s3.style.visibility).toBe('hidden')
    act(() => scene.frame!({ rawScroll: 0.5, visual: 0.25, lens: 0, beams: 0, wet: 1 }))
    expect(s3.style.visibility).toBe('hidden')
    // part way: the label is in, the last headline word, the body and the CTA are not yet
    act(() => scene.frame!({ rawScroll: 0.25, visual: 0.452, lens: 0, beams: 0, wet: 1 }))
    expect(s3.style.visibility).toBe('visible')
    expect(label.style.opacity).toBe('1')
    expect(words[3].style.opacity).toBe('0')
    expect(body.style.opacity).toBe('0')
    expect(cta.style.opacity).toBe('0')
    expect(words[0].style.filter).toMatch(/blur\(/)
    // settled Stage 3: everything shown, in place and sharp
    act(() => scene.frame!({ rawScroll: 0.5, visual: 0.5, lens: 0, beams: 0, wet: 1 }))
    for (const el of [label, ...words, body, cta]) {
      expect(el.style.opacity).toBe('1')
      expect(el.style.transform).toBe('translateY(0px)')
      expect(el.style.filter).toBe('none')
    }
    // Stage 4: gone again
    act(() => scene.frame!({ rawScroll: 0.75, visual: 0.75, lens: 1, beams: 1, wet: 1 }))
    expect(s3.style.visibility).toBe('hidden')
    // Stage 2's copy is never on screen with it
    act(() => scene.frame!({ rawScroll: 0.5, visual: 0.5, lens: 0, beams: 0, wet: 1 }))
    expect(container.querySelector<HTMLElement>('[data-chapter="vehicle"]')!.style.visibility).toBe('hidden')
    unmount()
  })

  it("shows the content's Deep water copy for Stage 4 on the right, revealed part by part as the headlight beams reach it", async () => {
    setWidth(1440)
    const { default: Page } = await import('./HomePage')
    const { container, unmount } = render(<Page />)
    await act(async () => {})
    const s4 = container.querySelector<HTMLElement>('[data-chapter="competition"]')!
    expect(s4.getAttribute('data-side')).toBe('right')
    expect(s4.getAttribute('data-stage')).toBe('4')
    expect(s4.classList.contains('rw-copy')).toBe(true)
    expect(s4.querySelector('.eyebrow')?.textContent).toBe('03 • Deep water')
    expect([...s4.querySelectorAll('h2 .rw-copy__line')].map((l) => l.textContent)).toEqual(['When visibility', 'ends, autonomy', 'begins.'])
    const words = [...s4.querySelectorAll<HTMLElement>('h2 .rw-word')]
    expect(words.map((w) => w.textContent)).toEqual(['When', 'visibility', 'ends,', 'autonomy', 'begins.'])
    expect(s4.querySelector('.rw-copy__body')?.textContent).toBe('The front camera and lights reveal the path ahead as the vehicle moves through deep water.')
    const cta = s4.querySelector<HTMLAnchorElement>('.link-arrow')!
    expect(cta.textContent).toBe('See the mission →')
    expect(cta.getAttribute('href')).toBe('/competition')
    const label = s4.querySelector<HTMLElement>('.eyebrow')!
    const body = s4.querySelector<HTMLElement>('.rw-copy__body')!
    const s3 = container.querySelector<HTMLElement>('[data-chapter="engineering"]')!
    // the scene is told where the copy is at rest, for the beams to cross it: its label and headline, its body and CTA
    // (jsdom lays nothing out, so here both boxes are empty)
    const none = { left: 0, top: 0, right: 0, bottom: 0 }
    expect(scene.targets.at(-1)).toEqual({ upper: none, lower: none })
    // hidden before any frame, at Stage 3, and while the sub settles, the lenses ignite and the beams reach out
    expect(s4.style.visibility).toBe('hidden')
    for (const visual of [0.5, 0.7, 0.705]) {
      act(() => scene.frame!({ rawScroll: 0.75, visual, lens: 1, beams: 1, wet: 1 }))
      expect(s4.style.visibility).toBe('hidden')
    }
    // part way: the label is in, the last headline word, the body and the CTA are not yet
    act(() => scene.frame!({ rawScroll: 0.75, visual: 0.72, lens: 1, beams: 1, wet: 1 }))
    expect(s4.style.visibility).toBe('visible')
    expect(label.style.opacity).toBe('1')
    expect(words[4].style.opacity).toBe('0')
    expect(body.style.opacity).toBe('0')
    expect(cta.style.opacity).toBe('0')
    expect(words[1].style.filter).toMatch(/blur\(/)
    expect(s3.style.visibility).toBe('hidden')
    // the Stage 4 rest: everything shown, in place and sharp
    act(() => scene.frame!({ rawScroll: 0.75, visual: 0.75, lens: 1, beams: 1, wet: 1 }))
    for (const el of [label, ...words, body, cta]) {
      expect(el.style.opacity).toBe('1')
      expect(el.style.transform).toBe('translateY(0px)')
      expect(el.style.filter).toBe('none')
    }
    // on into Stage 5: gone
    act(() => scene.frame!({ rawScroll: 1, visual: 0.9, lens: 0, beams: 0, wet: 1 }))
    expect(s4.style.visibility).toBe('hidden')
    // and straight back (a reverse jump) lands on the same full state
    act(() => scene.frame!({ rawScroll: 0.75, visual: 0.75, lens: 1, beams: 1, wet: 1 }))
    expect(s4.style.visibility).toBe('visible')
    for (const el of [label, ...words, body, cta]) expect(el.style.opacity).toBe('1')
    unmount()
  })

  it("shows the content's Team copy and statistics for Stage 5 on the left, revealed part by part and held to the end", async () => {
    setWidth(1440)
    const { default: Page } = await import('./HomePage')
    const { container, unmount } = render(<Page />)
    await act(async () => {})
    const s5 = container.querySelector<HTMLElement>('[data-chapter="team"]')!
    expect(s5.getAttribute('data-side')).toBe('left')
    expect(s5.getAttribute('data-stage')).toBe('5')
    expect(s5.querySelector('.eyebrow')?.textContent).toBe('04 • The team')
    expect([...s5.querySelectorAll('h2 .rw-copy__line')].map((l) => l.textContent)).toEqual(['Built by', 'students.', 'Driven by purpose.'])
    const words = [...s5.querySelectorAll<HTMLElement>('h2 .rw-word')]
    expect(words.map((w) => w.textContent)).toEqual(['Built', 'by', 'students.', 'Driven', 'by', 'purpose.'])
    expect(s5.querySelector('.rw-copy__body')?.textContent).toBe('Wailord is the result of students designing, fabricating, programming and testing one system together.')
    // the statistics: a description list, each figure with its label (numeral first on screen), in the content's order
    const stats = [...s5.querySelectorAll<HTMLElement>('dl.rw-figures > [data-part="stat"]')]
    expect(stats.map((s) => [s.querySelector('dd')?.textContent, s.querySelector('dt')?.textContent])).toEqual([
      ['08', 'Thrusters'], ['03', 'Core systems'], ['01', 'Autonomous vehicle'],
    ])
    // the CTA, to the Team page, in the place its reserve kept (same class, same label): revealed last, like the
    // other stages' CTAs
    expect(s5.querySelector('.rw-cta-reserve')).toBeNull()
    const cta = s5.querySelector<HTMLAnchorElement>('a.link-arrow')!
    expect([cta.textContent, cta.getAttribute('href')]).toEqual(['Meet the team →', '/team'])
    expect(cta.hasAttribute('inert')).toBe(true)
    // the parts in reveal order: label, words, body, statistics, CTA
    expect([...s5.querySelectorAll('[data-part]')].map((el) => el.getAttribute('data-part'))).toEqual([
      'label', 'word', 'word', 'word', 'word', 'word', 'word', 'body', 'stat', 'stat', 'stat', 'cta',
    ])
    const label = s5.querySelector<HTMLElement>('.eyebrow')!
    const body = s5.querySelector<HTMLElement>('.rw-copy__body')!
    // hidden before any frame, at Stage 4 and through the turn into Stage 5
    expect(s5.style.visibility).toBe('hidden')
    for (const visual of [0.75, 0.85, 0.93]) {
      act(() => scene.frame!({ rawScroll: 1, visual, lens: 0, beams: 0, wet: 1 }))
      expect(s5.style.visibility).toBe('hidden')
    }
    // part way: the label and the first words are in; the statistics are not yet (and so not read out)
    act(() => scene.frame!({ rawScroll: 1, visual: 0.955, lens: 0, beams: 0, wet: 1 }))
    expect(s5.style.visibility).toBe('visible')
    expect(label.style.opacity).toBe('1')
    expect(stats[0].style.opacity).toBe('0')
    expect(stats[0].style.visibility).toBe('hidden')
    expect(container.querySelector<HTMLElement>('[data-chapter="competition"]')!.style.visibility).toBe('hidden')
    // the end of the page: everything shown, in place and sharp
    act(() => scene.frame!({ rawScroll: 1, visual: 1, lens: 0, beams: 0, wet: 1 }))
    expect(cta.hasAttribute('inert')).toBe(false)
    for (const el of [label, ...words, body, ...stats, cta]) {
      expect(el.style.opacity).toBe('1')
      expect(el.style.visibility).toBe('') // shown: as its layer
      expect(el.style.transform).toBe('translateY(0px)')
      expect(el.style.filter).toBe('none')
    }
    // back up to Stage 4 (a reverse jump): gone
    act(() => scene.frame!({ rawScroll: 0.75, visual: 0.75, lens: 1, beams: 1, wet: 1 }))
    expect(s5.style.visibility).toBe('hidden')
    // and nothing of it shows through: no part overrides its hidden layer
    for (const el of [label, ...words, body, ...stats, cta]) expect(el.style.visibility).not.toBe('visible')
    unmount()
  })

  it('puts each stage at its place in the scroll: the ids its addresses use, focusable, named after the chapter it shows', async () => {
    setWidth(1440)
    const { default: Page } = await import('./HomePage')
    const { container, unmount } = render(<Page />)
    await act(async () => {})
    const stages = [...container.querySelectorAll<HTMLElement>('main.rw-track > section.rw-stage')]
    expect(stages.map((s) => [s.id, s.tabIndex, s.getAttribute('aria-label')])).toEqual([
      ['top', -1, 'Engineering autonomy beneath the surface.'],
      ['vehicle', -1, '01 The vehicle'],
      ['engineering', -1, '02 Integration'],
      ['competition', -1, '03 Deep water'],
      ['team', -1, '04 The team'],
    ])
    // each stage holds its own copy (all the copy is in the main landmark; the fixed layers carry no ids)
    expect(stages.map((s) => s.querySelector('.rw-hero, .rw-copy')?.getAttribute('data-chapter') ?? 'hero')).toEqual(['hero', 'vehicle', 'engineering', 'competition', 'team'])
    expect(container.querySelectorAll('.rw-copy[id], .rw-hero[id]')).toHaveLength(0)
    // the navbar and the dive's CTAs lead to the detail pages (the Hero's and each chapter's, in order), the wordmark
    // home (the footer's links have their own test)
    const links = [...container.querySelectorAll('header a, main a')].map((a) => a.getAttribute('href'))
    expect(links).toEqual(['/', '/vehicle', '/engineering', '/competition', '/team', '/vehicle', '/engineering', '/vehicle', '/engineering', '/competition', '/team'])
    unmount()
  })

  it('keeps a staged CTA unfocusable and out of the accessibility tree until it is visibly revealed', async () => {
    setWidth(1440)
    const { default: Page } = await import('./HomePage')
    const { container, unmount } = render(<Page />)
    await act(async () => {})
    const s3 = container.querySelector<HTMLElement>('[data-chapter="engineering"]')!
    const cta = s3.querySelector<HTMLAnchorElement>('[data-part="cta"]')!
    const words = [...s3.querySelectorAll<HTMLElement>('.rw-word')]
    expect(cta.hasAttribute('inert')).toBe(true)
    // the label is in, the CTA not yet: the CTA is hidden and inert, the words not yet in are hidden
    act(() => scene.frame!({ rawScroll: 0.5, visual: 0.452, lens: 0, beams: 0, wet: 1 }))
    expect(s3.style.visibility).toBe('visible')
    expect(cta.hasAttribute('inert')).toBe(true)
    expect(cta.style.visibility).toBe('hidden')
    expect(words.at(-1)!.style.visibility).toBe('hidden')
    // the CTA fading in: still inert while under half shown
    act(() => scene.frame!({ rawScroll: 0.5, visual: 0.491, lens: 0, beams: 0, wet: 1 }))
    expect(+cta.style.opacity).toBeGreaterThan(0)
    expect(+cta.style.opacity).toBeLessThan(0.5)
    expect(cta.hasAttribute('inert')).toBe(true)
    // shown: focusable and read out
    act(() => scene.frame!({ rawScroll: 0.5, visual: 0.5, lens: 0, beams: 0, wet: 1 }))
    expect(cta.hasAttribute('inert')).toBe(false)
    expect(cta.style.visibility).toBe('')
    // the Hero's links: inert once the Hero has mostly faded
    const hero = container.querySelector<HTMLElement>('.rw-hero')!
    act(() => scene.frame!({ rawScroll: 0, visual: 0, lens: 0, beams: 0, wet: 0 }))
    expect(hero.hasAttribute('inert')).toBe(false)
    act(() => scene.frame!({ rawScroll: 0.05, visual: 0.045, lens: 0, beams: 0, wet: 0 }))
    expect(+hero.style.opacity).toBeGreaterThan(0)
    expect(hero.hasAttribute('inert')).toBe(true)
    unmount()
  })

  it('passes the cursor to the scene for the headlights', async () => {
    setWidth(1440)
    const { default: Page } = await import('./HomePage')
    render(<Page />)
    await act(async () => {})
    window.dispatchEvent(new PointerEvent('pointermove', { clientX: 300, clientY: 200 }))
    expect(scene.pointer.at(-1)).toEqual([300, 200])
  })

  describe('hardened for production', () => {
    let y = 0
    let hidden = false
    const STAGE_TOP: Record<string, number> = { top: 0, vehicle: 900, engineering: 1800, competition: 2700, team: 3600 }
    /** A laid-out page: every stage (dive or static) is at its place in the scroll, the window scrolls for real. */
    const layout = () => {
      y = 0
      vi.spyOn(window, 'scrollTo').mockImplementation(((o: ScrollToOptions) => { y = o.top! }) as typeof window.scrollTo)
      vi.spyOn(window, 'scrollY', 'get').mockImplementation(() => y)
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
        const top = this.id in STAGE_TOP ? STAGE_TOP[this.id] - y : 0
        return { top, bottom: top + 900, left: 0, right: 1440, width: 1440, height: this.id in STAGE_TOP ? 900 : 0, x: 0, y: top, toJSON() {} } as DOMRect
      })
    }
    const water = () => (window as unknown as { __water?: unknown }).__water
    const quiet = () => vi.spyOn(console, 'error').mockImplementation(() => {})
    afterEach(() => {
      hidden = false
    })
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden })

    it('without WebGL 2 shows the static page on desktop and never starts the scene', async () => {
      gl.ok = false
      setWidth(1440)
      const { default: Page } = await import('./HomePage')
      const { container, unmount } = render(<Page />)
      await act(async () => {})
      expect(container.querySelector('.rw-static')).toBeTruthy()
      expect(container.querySelector('canvas')).toBeNull()
      expect(scene.created).toBe(0)
      unmount()
    })

    it('falls back to the static page when the scene cannot be created, leaving no canvas or poster behind', async () => {
      const err = quiet()
      scene.createError = new Error('no context')
      setWidth(1440)
      const { default: Page } = await import('./HomePage')
      const { container, unmount } = render(<Page />)
      await act(async () => {})
      expect(container.querySelector('.rw-static')).toBeTruthy()
      expect(container.querySelector('canvas, .rw-page')).toBeNull()
      expect(document.documentElement.hasAttribute('data-boot')).toBe(false)
      expect(err).toHaveBeenCalled()
      unmount()
    })

    it('falls back when the model fails to load: the scene is disposed, and its canvas and loading picture go', async () => {
      quiet()
      scene.loadError = new Error('404')
      setWidth(1440)
      document.documentElement.setAttribute('data-boot', 'poster') // as index.html leaves it on a load
      const { default: Page } = await import('./HomePage')
      const { container, unmount } = render(<Page />)
      await act(async () => {})
      expect(container.querySelector('.rw-static')).toBeTruthy()
      expect(container.querySelector('canvas')).toBeNull()
      // no picture left up, nothing half faded, nothing hidden: the static page opens on its own poster, as before
      expect(document.documentElement.hasAttribute('data-boot')).toBe(false)
      expect(document.documentElement.hasAttribute('data-live')).toBe(false)
      expect(container.querySelector('.journey-static__poster img')?.getAttribute('src')).toBe('/media/wailord-scroll-poster.webp')
      expect(scene.disposed).toBe(1)
      unmount()
    })

    it('falls back when the scene reports a failure once running (a shader that will not compile, a lost GPU context)', async () => {
      quiet()
      setWidth(1440)
      const { default: Page } = await import('./HomePage')
      const { container, unmount } = render(<Page />)
      await act(async () => {})
      expect(container.querySelector('canvas')).toBeTruthy()
      expect(document.documentElement.getAttribute('data-boot')).toBe('poster')
      await act(async () => scene.failure!('shader', new Error('compile')))
      expect(container.querySelector('.rw-static')).toBeTruthy()
      expect(container.querySelector('canvas')).toBeNull()
      expect(document.documentElement.hasAttribute('data-boot')).toBe(false)
      expect(scene.disposed).toBe(1)
      unmount()
    })

    it('never leaves the loading poster up for good: after 30 s of the page in view without a first frame, the static page', async () => {
      quiet()
      vi.useFakeTimers()
      setWidth(1440)
      const { default: Page } = await import('./HomePage')
      const { container, unmount } = render(<Page />)
      hidden = true // a background tab draws nothing: that time does not count
      await act(async () => { await vi.advanceTimersByTimeAsync(60000) })
      expect(container.querySelector('canvas')).toBeTruthy()
      hidden = false
      await act(async () => { await vi.advanceTimersByTimeAsync(29000) })
      expect(document.documentElement.getAttribute('data-boot')).toBe('poster')
      await act(async () => { await vi.advanceTimersByTimeAsync(2000) })
      expect(container.querySelector('.rw-static')).toBeTruthy()
      expect(container.querySelector('canvas')).toBeNull()
      expect(document.documentElement.hasAttribute('data-boot')).toBe(false)
      unmount()
    })

    it('keeps the scene once its first frame is up, however long the reader stays', async () => {
      vi.useFakeTimers()
      setWidth(1440)
      const { default: Page } = await import('./HomePage')
      const { container, unmount } = render(<Page />)
      await act(async () => { scene.firstFrame!() })
      await act(async () => { await vi.advanceTimersByTimeAsync(120000) })
      expect(container.querySelector('canvas')).toBeTruthy()
      expect(container.querySelector('.rw-static')).toBeNull()
      unmount()
    })

    it('the fallback opens at the stage of the URL hash', async () => {
      quiet()
      layout()
      setUrl('#competition')
      setWidth(1440)
      const { default: Page } = await import('./HomePage')
      const { container, unmount } = render(<Page />)
      await act(async () => {})
      expect(y).toBe(2700) // the dive, at Stage 4
      await act(async () => scene.failure!('context'))
      expect(container.querySelector('.rw-static')).toBeTruthy()
      expect(y).toBe(2700 + 24) // the static page's Deep water chapter, just under the navbar
      unmount()
    })

    it('the fallback opens at the stage the reader had scrolled to, when that is not the hash', async () => {
      quiet()
      layout()
      setWidth(1440)
      const { default: Page } = await import('./HomePage')
      const { container, unmount } = render(<Page />)
      await act(async () => {})
      y = 1900 // scrolled by hand into Stage 3
      await act(async () => scene.failure!('context'))
      expect(container.querySelector('.rw-static')).toBeTruthy()
      expect(y).toBe(1800 + 24) // Integration
      unmount()
    })

    it('measures the Stage 4 copy again for the beams whenever a web font finishes loading late', async () => {
      const fonts = Object.assign(new EventTarget(), { ready: Promise.resolve() })
      Object.defineProperty(document, 'fonts', { configurable: true, value: fonts })
      setWidth(1440)
      const { default: Page } = await import('./HomePage')
      const { unmount } = render(<Page />)
      await act(async () => {})
      const before = scene.targets.length
      await act(async () => { fonts.dispatchEvent(new Event('loadingdone')) })
      expect(scene.targets.length).toBe(before + 1)
      unmount()
      fonts.dispatchEvent(new Event('loadingdone'))
      expect(scene.targets.length).toBe(before + 1) // not after the page is gone
      delete (document as unknown as { fonts?: unknown }).fonts
    })

    it('exposes no debug global and reads no statistics without ?debug=1', async () => {
      vi.useFakeTimers()
      setWidth(1440)
      const { default: Page } = await import('./HomePage')
      const { container, unmount } = render(<Page />)
      await act(async () => { await vi.advanceTimersByTimeAsync(2000) })
      expect(water()).toBeUndefined()
      expect('__water' in window).toBe(false)
      expect(scene.statsRead).toBe(0)
      expect(container.querySelector('.rw-stats, .rw-lamp, .rw-safe')).toBeNull()
      unmount()
    })

    it('with ?debug=1 exposes the scene for review, and removes it on unmount and on a fallback', async () => {
      quiet()
      setUrl('?debug=1')
      setWidth(1440)
      const { default: Page } = await import('./HomePage')
      let r = render(<Page />)
      await act(async () => {})
      expect(water()).toBeTruthy()
      r.unmount()
      expect('__water' in window).toBe(false)
      r = render(<Page />)
      await act(async () => {})
      expect(water()).toBeTruthy()
      await act(async () => scene.failure!('shader'))
      expect('__water' in window).toBe(false)
      r.unmount()
    })
  })
})

describe('after the dive: Beyond the waterline, the program index and the footer', () => {
  const VH = 800
  const BEYOND = 5.35 * VH // Beyond's place: after the dive's five screens and Stage 5's reading hold
  const PROGRAM = BEYOND + VH // the index straight after it (Beyond a screen tall)
  /** The page laid out at a scroll (rects as the browser gives them). */
  function layoutAt(y: number) {
    vi.stubGlobal('innerHeight', VH)
    vi.stubGlobal('scrollY', y)
    const tops: Record<string, [number, number]> = {
      top: [0, VH], vehicle: [VH, VH], engineering: [2 * VH, VH], competition: [3 * VH, VH], team: [4 * VH, VH],
      beyond: [BEYOND, VH], program: [PROGRAM, 1.2 * VH],
    }
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const el = this as HTMLElement
      const now = Number(window.scrollY)
      const box = (top: number, height: number) => ({ top, bottom: top + height, left: 0, right: 1440, width: 1440, height, x: 0, y: top, toJSON() {} }) as DOMRect
      if (el.id in tops) return box(tops[el.id][0] - now, tops[el.id][1])
      if (el.classList?.contains('rw-nav')) return box(0, 80)
      return box(0, 0)
    })
  }
  const scrollTo = (y: number) => {
    vi.stubGlobal('scrollY', y)
    act(() => { window.dispatchEvent(new Event('scroll')) })
  }
  /** Everything the page sets after the dive, to compare states. */
  const state = (c: HTMLElement) => {
    const depth = c.querySelector<HTMLElement>('.rw-depth')!
    const nav = c.querySelector<HTMLElement>('.rw-nav')!
    return {
      canvas: c.querySelector<HTMLElement>('.rw-canvas')!.style.transform,
      team: c.querySelector<HTMLElement>('[data-chapter="team"]')!.style.transform,
      page: c.querySelector<HTMLElement>('.rw-page')!.style.background,
      depth: [depth.style.visibility, depth.style.backgroundColor, depth.style.backdropFilter],
      radius: c.querySelector<HTMLElement>('#beyond')!.style.getPropertyValue('--rw-beyond-radius'),
      parts: [...c.querySelectorAll<HTMLElement>('#beyond [data-part]')].map((p) => [p.style.opacity, p.style.transform]),
      nav: nav.style.color,
      bar: nav.style.backgroundColor,
      beyond: c.querySelector<HTMLElement>('#beyond')!.style.transform,
    }
  }
  const render1440 = async () => {
    setWidth(1440)
    layoutAt(0)
    const { default: Page } = await import('./HomePage')
    const r = render(<Page />)
    await act(async () => {})
    act(() => scene.frame!({ rawScroll: 1, visual: 1, lens: 0, beams: 0, wet: 1, topWet: 1 }))
    return r
  }

  it("reads the dive's scroll against the bottom of its last stage, so the longer page does not retime it", async () => {
    const { container, unmount } = await render1440()
    expect(scene.ends.at(-1)).toBe(5 * VH) // the bottom of the Team stage: exactly the five-screen page's height
    // after the five stages: the darkening for the one cover, Stage 5's hold, Beyond, then the index; the footer last
    const main = container.querySelector('main.rw-track')!
    expect([...main.children].map((e) => e.id || e.className)).toEqual(['top', 'vehicle', 'engineering', 'competition', 'team', 'rw-depth', 'rw-beyond-hold', 'beyond', 'program'])
    expect(main.nextElementSibling?.tagName).toBe('FOOTER')
    expect(container.querySelector<HTMLElement>('.rw-beyond-hold')!.style.height).toBe('35vh')
    // nothing of the removed second cover
    expect(container.querySelector('.rw-beyond-pin, .rw-program-hold, .rw-depth--program, .rw-program--live')).toBeNull()
    window.dispatchEvent(new Event('resize'))
    expect(scene.ends.at(-1)).toBe(5 * VH)
    unmount()
  })

  it('leaves Stage 5 exactly as approved, and the section off screen, until the hold after Stage 5 is over', async () => {
    const { container, unmount } = await render1440()
    const untouched = state(container)
    expect(untouched).toEqual({
      canvas: '', team: '', page: '', depth: ['hidden', '', ''], radius: '32px', nav: 'rgb(244, 248, 255)', bar: '', beyond: '',
      parts: [['0', 'translateY(12px)'], ['0', 'translateY(28px)'], ['0', 'translateY(28px)'], ['0', 'translateY(28px)']],
    })
    for (const y of [VH, 4 * VH, 4.2 * VH, 4.35 * VH]) {
      scrollTo(y)
      expect(state(container), String(y)).toEqual(untouched)
    }
    unmount()
  })

  it('raises Beyond over Stage 5 from its own progress, and lowers it back to exactly the same states in reverse', async () => {
    const { container, unmount } = await render1440()
    const enter = BEYOND - VH
    scrollTo(4 * VH)
    const before = state(container)
    const ys = Array.from({ length: 21 }, (_, i) => enter + (i * VH) / 20)
    const forward = ys.map((y) => (scrollTo(y), state(container)))
    expect(forward[10]).toMatchObject({ canvas: 'scale(0.9925)', team: 'scale(0.9925)', page: 'var(--navy-950)', depth: ['visible', 'rgba(3, 10, 24, 0.21)', 'blur(4px)'], radius: '32px', nav: 'rgb(244, 248, 255)', bar: '' })
    scrollTo(enter + 0.95 * VH)
    expect(state(container).nav).toBe('rgb(128, 141, 168)')
    // covering: the full response, square corners, all of the copy in place (the columns last), the navbar navy, no backing yet
    expect(forward[20]).toEqual({
      canvas: 'scale(0.985)', team: 'scale(0.985)', page: 'var(--navy-950)', depth: ['visible', 'rgba(3, 10, 24, 0.42)', 'blur(8px)'], radius: '0px',
      parts: [['1', ''], ['1', ''], ['1', ''], ['1', '']], nav: 'rgb(12, 34, 80)', bar: '', beyond: '',
    })
    const back = [...ys].reverse().map((y) => (scrollTo(y), state(container))).reverse()
    expect(back).toEqual(forward)
    scrollTo(4 * VH)
    expect(state(container)).toEqual(before)
    scrollTo(enter + VH)
    expect(state(container)).toEqual(forward[20])
    scrollTo(4 * VH)
    expect(state(container)).toEqual(before)
    scrollTo(ys[7])
    expect(state(container)).toEqual(forward[7])
    unmount()
  })

  it('then lets Beyond scroll on as a page (no second cover): the navbar takes a backing, and crossfades only as the navy boundary passes behind it', async () => {
    const { container, unmount } = await render1440()
    const covered = (scrollTo(BEYOND), state(container))
    // Beyond scrolling on: nothing of Stage 5's cover changes, Beyond is never moved, scaled or dimmed; the bar takes the
    // pale page's colour over its first 48px
    scrollTo(BEYOND + 24)
    expect(state(container)).toEqual({ ...covered, bar: 'rgba(244, 248, 255, 0.5)' })
    const pale = (scrollTo(PROGRAM - 100), state(container))
    expect(pale).toEqual({ ...covered, bar: 'rgb(244, 248, 255)' }) // (full alpha, written as rgb)
    // the index's top edge behind the 80px bar: its colours crossfade with the boundary, half way at half way
    scrollTo(PROGRAM - 40)
    expect(state(container)).toEqual({ ...covered, nav: 'rgb(128, 141, 168)', bar: 'rgb(124, 129, 140)' })
    const dark = (scrollTo(PROGRAM + 10), state(container))
    expect(dark).toEqual({ ...covered, nav: 'rgb(244, 248, 255)', bar: 'rgb(3, 10, 24)' })
    scrollTo(PROGRAM + 2 * VH)
    expect(state(container)).toEqual(dark)
    // in reverse, the same states, back to the settled cover exactly
    scrollTo(PROGRAM - 100)
    expect(state(container)).toEqual(pale)
    scrollTo(BEYOND)
    expect(state(container)).toEqual(covered)
    // the index itself is never set from the scroll
    expect(container.querySelector('#program')!.getAttribute('style')).toBeNull()
    unmount()
  })

  it('keeps Beyond an ordinary section after its cover: no pinning, no second sheet in the stylesheet', () => {
    const css = fs.readFileSync(path.resolve(__dirname, 'home.css'), 'utf8')
    expect(css).not.toMatch(/position:\s*sticky/)
    expect(css).not.toMatch(/rw-depth--program|rw-program--live|--rw-program-radius/)
    expect(css).toMatch(/\.rw-program\s*\{[^}]*background:\s*var\(--navy-950\)/)
    // (the footer is every page's: its own stylesheet)
    const footer = fs.readFileSync(path.resolve(__dirname, '../../components/SiteFooter.css'), 'utf8')
    expect(footer).toMatch(/\.rw-footer\s*\{[^}]*background:\s*var\(--navy-950\)/)
    expect(footer).not.toMatch(/position:\s*sticky/)
  })

  it('lists the four destinations straight after a short introduction, as plain content (no links), on the dive and the static page', async () => {
    for (const [width, reduced] of [[1440, false], [390, false], [1440, true]] as const) {
      setWidth(width, reduced)
      layoutAt(0)
      const { default: Page } = await import('./HomePage')
      const { container, unmount } = render(<Page />)
      await act(async () => {})
      const p = container.querySelector<HTMLElement>('#program')!
      expect(p.previousElementSibling?.id, `${width} ${reduced}`).toBe('beyond')
      expect({
        heading: [p.querySelector('h2')!.textContent, p.getAttribute('aria-labelledby') === p.querySelector('h2')!.id],
        children: [...p.querySelector('.rw-program__inner')!.children].map((e) => e.tagName),
        intro: p.querySelector('.rw-program__intro')!.textContent,
        rows: [...p.querySelectorAll('ol > li')].map((li) => [li.querySelector('.rw-program__number')!.textContent, li.querySelector('h3')!.textContent, li.querySelector('p')!.textContent]),
      }).toEqual({
        heading: ['Explore RoboSubLA', true],
        children: ['H2', 'P', 'OL'], // the label, the introduction, the rows: no headline of its own
        intro: 'The dive is only the beginning. Discover the vehicle, the systems, the competition and the people behind RoboSubLA.',
        rows: [
          ['01', 'Vehicle', 'The autonomous platform beneath the mission.'],
          ['02', 'Engineering', 'Mechanical, electrical and software systems working as one.'],
          ['03', 'Competition', 'The challenges that turn engineering into performance.'],
          ['04', 'Team', 'The students building what comes next.'],
        ],
      })
      expect(p.querySelectorAll('a, button, [tabindex], [href]')).toHaveLength(0)
      expect(p.className).toBe('rw-program')
      unmount()
    }
  })

  it('below 900px and with reduced motion: Beyond, the index and the footer stacked after the Team section, nothing set from the scroll', async () => {
    for (const [width, reduced] of [[390, false], [820, false], [1440, true]] as const) {
      setWidth(width, reduced)
      const { default: Page } = await import('./HomePage')
      const { container, unmount } = render(<Page />)
      const b = container.querySelector<HTMLElement>('#beyond')!
      expect(container.querySelector('.rw-static'), `${width}`).toBeTruthy()
      expect(b.previousElementSibling?.id).toBe('team')
      expect(b.nextElementSibling?.id).toBe('program')
      expect(container.querySelector('main')!.nextElementSibling?.tagName).toBe('FOOTER')
      expect(b.classList.contains('rw-beyond--live')).toBe(false)
      expect(container.querySelector('.rw-depth, .rw-beyond-hold, canvas')).toBeNull()
      for (const p of b.querySelectorAll<HTMLElement>('[data-part]')) expect(p.getAttribute('style')).toBeNull()
      unmount()
    }
  })

  it("has Beyond's copy on the dive and on the static page alike: the new body (no claim of testing) and the three columns, no CTA", async () => {
    const copyOf = (s: HTMLElement) => ({
      label: s.querySelector('.eyebrow')!.textContent,
      title: s.querySelector('h2')!.textContent,
      titleLines: [...s.querySelectorAll('.rw-beyond__line')].map((l) => l.textContent!.trim()),
      body: s.querySelector('.rw-beyond__body')!.textContent,
      columns: [...s.querySelectorAll('.rw-beyond__column')].map((c) => [c.querySelector('h3')!.textContent, c.querySelector('p')!.textContent]),
      named: s.getAttribute('aria-labelledby') === s.querySelector('h2')!.id,
      links: s.querySelectorAll('a, button').length,
    })
    const want = {
      label: 'Beyond the waterline',
      title: 'The work behind the dive.',
      titleLines: ['The work', 'behind the dive.'],
      body: 'Mechanical design, electronics, controls, autonomy and computer vision converge in one student-built autonomous platform developed at Cal State LA.',
      columns: [
        ['Design', 'Mechanical and electrical systems shaped around the mission.'],
        ['Integrate', 'Hardware and software brought together as one vehicle.'],
        ['Validate', 'Simulation, iteration and system-level checks refine the build.'],
      ],
      named: true,
      links: 0,
    }
    for (const [width, reduced] of [[1440, false], [390, false], [1440, true]] as const) {
      setWidth(width, reduced)
      layoutAt(0)
      const { default: Page } = await import('./HomePage')
      const { container, unmount } = render(<Page />)
      await act(async () => {})
      const b = container.querySelector<HTMLElement>('#beyond')!
      expect(copyOf(b), `${width} ${reduced}`).toEqual(want)
      expect(b.textContent).not.toMatch(/tested/i)
      unmount()
    }
    const css = fs.readFileSync(path.resolve(__dirname, 'home.css'), 'utf8')
    expect(css).toMatch(/\.rw-beyond__title\s*\{[^}]*text-transform:\s*uppercase/)
  })

  it("ends the page with the footer: the wordmark, the line, the site's pages, back to top and the university, the copyright; nothing unconfirmed", async () => {
    for (const [width, reduced] of [[1440, false], [390, false], [1440, true]] as const) {
      setWidth(width, reduced)
      layoutAt(0)
      const { default: Page } = await import('./HomePage')
      const { container, unmount } = render(<Page />)
      await act(async () => {})
      const f = container.querySelector<HTMLElement>('footer.rw-footer')!
      expect(f, `${width} ${reduced}`).toBeTruthy()
      expect([...f.querySelectorAll('a')].map((a) => [a.textContent!.replace(/\s+/g, ' ').trim(), a.getAttribute('href')])).toEqual([
        ['Vehicle', '/vehicle'], ['Engineering', '/engineering'], ['Competition', '/competition'], ['Team', '/team'],
        ['Back to top', '#top'], ['Cal State LA ↗', 'https://www.calstatela.edu/'],
      ])
      expect(f.querySelector('nav')?.getAttribute('aria-label')).toBe('Footer')
      expect(f.textContent).toContain('Built by students. Driven by purpose.')
      expect(f.textContent).toContain('© RoboSubLA · California State University, Los Angeles')
      expect(f.querySelector('.rw-footer__wordmark')?.getAttribute('aria-hidden')).toBe('true')
      expect(f.querySelectorAll('a[href^="mailto:"], a[href^="tel:"], form, input')).toHaveLength(0)
      expect(f.textContent).not.toMatch(/TODO|@|instagram|sponsor/i)
      unmount()
    }
  })

  it("sends the footer's Back to top and the wordmark to the Hero, and an old stage address to its stage (instantly, with a history entry)", async () => {
    window.history.replaceState({}, '', '/') // the homepage's own address
    const { container, unmount } = await render1440()
    const jumps: number[] = []
    vi.spyOn(window, 'scrollTo').mockImplementation(((o: ScrollToOptions) => { jumps.push(o.top ?? NaN) }) as typeof window.scrollTo)
    vi.stubGlobal('scrollY', PROGRAM + VH)
    const top = [...container.querySelectorAll<HTMLAnchorElement>('footer a')].find((a) => a.getAttribute('href') === '#top')!
    act(() => { top.click() })
    expect(location.pathname + location.hash).toBe('/#top')
    expect(jumps.at(-1)).toBe(0)
    // the wordmark (/): the Hero too, as before
    window.history.replaceState({}, '', '/#team')
    act(() => { container.querySelector<HTMLAnchorElement>('.nav__brand')!.click() })
    expect(location.pathname + location.hash).toBe('/#top')
    expect(jumps.at(-1)).toBe(0)
    // a legacy stage address in a link still goes to its stage
    const old = document.createElement('a')
    old.href = '/#vehicle'
    container.appendChild(old)
    act(() => { old.click() })
    expect(location.hash).toBe('#vehicle')
    expect(jumps.at(-1)).toBe(VH) // Stage 2's place
    unmount()
  })

  it("while loading, shows the Hero still only at the Hero, the stage's own tone anywhere else, and the copy for the place", async () => {
    setWidth(1440)
    layoutAt(0)
    const jumps = vi.spyOn(window, 'scrollTo')
    const { default: Page } = await import('./HomePage')
    const { container, unmount } = render(<Page />)
    await act(async () => {})
    const html = document.documentElement
    const hero = container.querySelector<HTMLElement>('.rw-hero')!
    const vehicle = container.querySelector<HTMLElement>('[data-chapter="vehicle"]')!
    const tone = () => html.style.getPropertyValue('--boot-tone')
    expect(html.getAttribute('data-boot')).toBe('poster')
    expect(tone()).toBe(toneAt(0))
    expect(hero.style.opacity).toBe('1')
    // on toward Stage 2 before the scene is ready: no Hero still over it, the stage's tone, its copy (not the Hero's)
    scrollTo(VH)
    expect(html.getAttribute('data-boot')).toBe('plain')
    expect(tone()).toBe(toneAt(0.25))
    expect(tone()).toBe(`rgb(${[6, 91, 142].join(', ')})`) // Stage 2's own (BOOT_TONES[1])
    expect(hero.style.opacity).toBe('0')
    expect(hero.style.visibility).toBe('hidden')
    expect(vehicle.style.opacity).toBe('1')
    // a fast scroll on toward Stage 3: its tone, nothing of the Hero or Stage 2
    scrollTo(2.2 * VH)
    expect(html.getAttribute('data-boot')).toBe('plain')
    expect(tone()).toBe(toneAt(0.55))
    expect(hero.style.visibility).toBe('hidden')
    expect(vehicle.style.visibility).toBe('hidden')
    // back to the Hero: the still again, the Hero's copy
    scrollTo(0)
    expect(html.getAttribute('data-boot')).toBe('poster')
    expect(hero.style.opacity).toBe('1')
    // ready while the reader is at Stage 3: the scene shows where they are (no jump back), the view no longer changes
    scrollTo(2 * VH)
    await act(async () => { scene.firstFrame!() })
    expect(html.hasAttribute('data-live')).toBe(true)
    scrollTo(0.5 * VH)
    expect(html.getAttribute('data-boot')).toBe('plain')
    expect(jumps).not.toHaveBeenCalled()
    unmount()
    expect(html.hasAttribute('data-boot')).toBe(false)
    expect(html.style.getPropertyValue('--boot-tone')).toBe('')
  })

  it('paints the Hero copy from its first commit in the state for where the page opens: shown at the Hero, hidden past it', async () => {
    // (what the first frame shows: read before the page's effects run, as the browser may paint before them)
    const { useLayoutEffect } = await import('react')
    const seen: { opacity: string; visibility: string; inert: boolean }[] = []
    function FirstCommit() {
      useLayoutEffect(() => {
        const hero = document.querySelector<HTMLElement>('.rw-hero')!
        seen.push({ opacity: hero.style.opacity, visibility: hero.style.visibility, inert: hero.hasAttribute('inert') })
      }, [])
      return null
    }
    setWidth(1440)
    const { default: Page } = await import('./HomePage')
    for (const [url, state, shown] of [['/', null, true], ['/#top', null, true], ['/#competition', null, false], ['/', { y: 2400 }, false]] as const) {
      window.history.replaceState(state, '', url)
      layoutAt(0)
      const { unmount } = render(<><Page /><FirstCommit /></>)
      await act(async () => {})
      expect(seen.pop(), `${url} ${JSON.stringify(state)}`).toEqual(shown ? { opacity: '1', visibility: '', inert: false } : { opacity: '0', visibility: 'hidden', inert: true })
      unmount()
    }
  })

  it('opens at a stage address while loading on that stage’s tone, never the Hero still', async () => {
    window.history.replaceState(null, '', '/#team')
    setWidth(1440)
    layoutAt(4 * VH)
    const { default: Page } = await import('./HomePage')
    const { unmount } = render(<Page />)
    await act(async () => {})
    expect(document.documentElement.getAttribute('data-boot')).toBe('plain')
    expect(document.documentElement.style.getPropertyValue('--boot-tone')).toBe(toneAt(1))
    expect(BOOT_TONES[4]).toBe('#081423')
    unmount()
  })

})
