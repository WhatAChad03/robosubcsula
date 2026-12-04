import { act, fireEvent, render, within } from '@testing-library/react'
import fs from 'fs'
import path from 'path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BEYOND, CHAPTERS as HOME_CHAPTERS } from '../../content/copy'
import { PAGES } from '../../content/pages'
import { BEATS, CHAPTERS, DISCIPLINES, ENGINEERING_MEDIA, LINKS, MECHANICAL, NODES } from './engineering'
import EngineeringPage from './EngineeringPage'

afterEach(() => {
  document.title = ''
  reducedMotion(false)
  document.head.querySelectorAll('meta[name="description"]').forEach((m) => m.remove())
  vi.unstubAllGlobals()
})

/** IntersectionObserver, driven by the test: `fire(target, true)` tells every observer of target it came into view. */
function observers() {
  const all: { cb: (e: Partial<IntersectionObserverEntry>[]) => void; targets: Set<Element> }[] = []
  vi.stubGlobal('IntersectionObserver', class {
    o: (typeof all)[number]
    constructor(cb: (e: Partial<IntersectionObserverEntry>[]) => void) { this.o = { cb, targets: new Set() }; all.push(this.o) }
    observe(t: Element) { this.o.targets.add(t) }
    unobserve(t: Element) { this.o.targets.delete(t) }
    disconnect() { this.o.targets.clear() }
  })
  return (target: Element, isIntersecting: boolean) => act(() => {
    for (const o of all) if (o.targets.has(target)) o.cb([{ target, isIntersecting }])
  })
}

/** Reduced motion asked for (or not). */
const reducedMotion = (on: boolean) => vi.stubGlobal('matchMedia', (q: string) => ({
  matches: on && q.includes('reduced-motion'), media: q, addEventListener() {}, removeEventListener() {},
}))

async function show() {
  const r = render(<EngineeringPage />)
  await act(async () => {})
  return r
}

describe('the Engineering page', () => {
  it("is one page in the site's shell: its navbar entry marked, one h1 (for the router to focus), main, the footer", async () => {
    const { container } = await show()
    expect(container.querySelectorAll('header.nav')).toHaveLength(1)
    expect(container.querySelector('header.nav [aria-current="page"]')?.getAttribute('href')).toBe('/engineering')
    expect(container.querySelectorAll('h1')).toHaveLength(1)
    const h1 = container.querySelector('h1')!
    expect(h1.closest('main')).toBeTruthy()
    expect(h1.tabIndex).toBe(-1)
    expect(h1.hasAttribute('data-route-focus')).toBe(true)
    expect(h1.textContent).toBe(BEYOND.title.join(' '))
    expect(container.querySelector('footer.rw-footer')!.closest('main')).toBeNull()
    expect(container.querySelectorAll('iframe')).toHaveLength(0)
    expect(document.title).toBe('Engineering — RoboSubLA')
    expect(document.head.querySelector<HTMLMetaElement>('meta[name="description"]')?.content).toBe(PAGES.engineering.meta.description)
  })

  it('starts with a clear navbar over the opening, with one backdrop for both navigation rows hidden behind them', async () => {
    const { container } = await show()
    const page = container.querySelector<HTMLElement>('.ep-page')!
    expect(page.getAttribute('data-nav')).toBe('clear')
    expect(page.getAttribute('data-nav-tone')).toBe('dark')
    const back = container.querySelector('.ep-navback')!
    expect(back.getAttribute('aria-hidden')).toBe('true')
    // decorative only: outside the navbar and the main content, never focusable
    expect(back.closest('header, main')).toBeNull()
    expect(back.querySelector('a, button, [tabindex]')).toBeNull()
  })

  it('tells its story in numbered chapters, in order: Mechanical, Electrical, Software & autonomy, Integration', async () => {
    const { container } = await show()
    const chapters = [...container.querySelectorAll<HTMLElement>('main section[data-chapter]')]
    expect(chapters.map((c) => c.id)).toEqual(['mechanical', 'electrical', 'software', 'integration'])
    chapters.forEach((c, i) => {
      expect(c.querySelector('.ep-chapter__n')?.textContent).toBe(CHAPTERS[i].n)
      expect(document.getElementById(c.getAttribute('aria-labelledby')!)?.tagName).toBe('H2')
    })
    // headings never skip a level
    const levels = [...container.querySelectorAll('main h1, main h2, main h3')].map((h) => Number(h.tagName[1]))
    levels.forEach((l, i) => i > 0 && expect(l - levels[i - 1]).toBeLessThanOrEqual(1))
  })

  it('opens on a pinned scene: the heading, the vehicle, each discipline in turn and the overview, all in the page', async () => {
    const { container } = await show()
    const open = container.querySelector<HTMLElement>('section.ep-open')!
    expect(open.querySelector('h1')).toBeTruthy()
    expect(open.querySelector('.ep-open__stage')).toBeTruthy()
    // the vehicle: its first view as a described picture (eager), the frames drawn over it, the lit parts on top
    expect(open.querySelector('.ep-open__poster')!.getAttribute('src')).toBe('/media/engineering/sequence/f000.webp')
    expect(open.querySelector('canvas')!.getAttribute('aria-hidden')).toBe('true')
    expect([...open.querySelectorAll('.ep-open__lit')].map((i) => i.getAttribute('src'))).toEqual(BEATS.map((b) => `/media/engineering/sequence/lit-${b.id}.webp`))
    // every discipline's words, whatever has been scrolled
    const beats = [...open.querySelectorAll('.ep-beat')]
    expect(beats.map((b) => b.querySelector('.ep-beat__label')!.textContent)).toEqual(BEATS.map((b) => `${b.n} ${b.label}`))
    beats.forEach((b, k) => expect(b.textContent).toContain(BEATS[k].text))
    expect(open.querySelector('.ep-open__release')!.textContent).toContain(BEYOND.body)
    // the water behind: generated and illustrative, a silent loop with a poster, hidden from assistive technology
    const video = open.querySelector('video')!
    expect(video.muted).toBe(true)
    expect(video.loop).toBe(true)
    expect(video.hasAttribute('playsinline')).toBe(true)
    expect(video.getAttribute('poster')).toBe('/media/engineering/deep-loop-poster.webp')
    expect([...video.querySelectorAll('source')].map((x) => x.getAttribute('type'))).toEqual(['video/webm', 'video/mp4'])
    for (const x of video.querySelectorAll('source')) expect(fs.existsSync(path.resolve(__dirname, '../../../public', x.getAttribute('src')!.slice(1)))).toBe(true)
    expect(video.closest('[aria-hidden="true"]')).toBeTruthy()
  })

  it('with reduced motion, opens on still pictures instead: no video, no frames to scrub, each discipline with its lit still', async () => {
    reducedMotion(true)
    const { container } = await show()
    const open = container.querySelector<HTMLElement>('section.ep-open')!
    expect(open.hasAttribute('data-static')).toBe(true)
    expect(container.querySelector('.ep-page')!.hasAttribute('data-motion')).toBe(false)
    expect(container.querySelectorAll('video, canvas')).toHaveLength(0)
    expect(open.querySelector('.ep-open__water')!.getAttribute('src')).toBe('/media/engineering/deep-loop-poster.webp')
    const stills = [...open.querySelectorAll('.ep-beat__still')]
    expect(stills).toHaveLength(3)
    stills.forEach((f, k) => {
      const [base, lit] = [...f.querySelectorAll('img')]
      expect(base.getAttribute('src')).toBe(`/media/engineering/sequence/f0${(k + 1) * 24}.webp`)
      expect(base.getAttribute('alt')!.length).toBeGreaterThan(20)
      expect(lit.getAttribute('src')).toBe(`/media/engineering/sequence/lit-${BEATS[k].id}.webp`)
    })
  })

  it("goes to the chapter its address names when opened there (but keeps a refresh's place)", async () => {
    const jumps: string[] = []
    // (jsdom has no scrollIntoView)
    const before = HTMLElement.prototype.scrollIntoView
    HTMLElement.prototype.scrollIntoView = function (this: HTMLElement) { jumps.push(this.id) }
    history.replaceState(null, '', '/engineering#software')
    let r = await show()
    expect(jumps).toEqual(['software'])
    r.unmount()
    history.replaceState({ y: 400 }, '', '/engineering#software')
    r = await show()
    expect(jumps).toEqual(['software'])
    r.unmount()
    history.replaceState(null, '', '/engineering#nothing')
    await show()
    expect(jumps).toEqual(['software'])
    history.replaceState(null, '', '/')
    HTMLElement.prototype.scrollIntoView = before
  })

  it('has a chapter bar that links to every chapter and marks the one being read', async () => {
    const fire = observers()
    const { container } = await show()
    const bar = container.querySelector('nav[aria-label="Chapters"]')!
    const links = [...bar.querySelectorAll('a')]
    expect(links.map((a) => a.getAttribute('href'))).toEqual(CHAPTERS.map((c) => `#${c.id}`))
    expect(bar.querySelectorAll('[aria-current]')).toHaveLength(0)
    fire(document.getElementById('electrical')!, true)
    expect(links.filter((a) => a.getAttribute('aria-current') === 'true').map((a) => a.getAttribute('href'))).toEqual(['#electrical'])
    fire(document.getElementById('electrical')!, false)
    fire(document.getElementById('integration')!, true)
    expect(links.filter((a) => a.getAttribute('aria-current') === 'true').map((a) => a.getAttribute('href'))).toEqual(['#integration'])
  })

  it('tells each chapter in steps, its figure following the step being read', async () => {
    const fire = observers()
    const { container } = await show()
    const steps = (id: string) => [...container.querySelectorAll(`#${id} .ep-step`)]
    const activeStep = (id: string) => steps(id).findIndex((s) => s.hasAttribute('data-active'))
    // the first step to begin with; every step's words always in the page
    expect(['mechanical', 'electrical', 'software'].map(activeStep)).toEqual([0, 0, 0])
    expect(steps('mechanical').map((s) => s.querySelector('h3')!.textContent)).toEqual(MECHANICAL.map((m) => m.name))
    // mechanical: each step marks its parts on the CAD design; the last turns to the built vehicle
    const mech = container.querySelector('#mechanical figure')!
    expect(mech.querySelectorAll('.ep-mech__point[data-on]')).toHaveLength(MECHANICAL[0].points.length)
    fire(steps('mechanical')[2], true)
    expect(activeStep('mechanical')).toBe(2)
    expect(mech.querySelectorAll('.ep-mech__point[data-on]')).toHaveLength(MECHANICAL[2].points.length)
    fire(steps('mechanical')[3], true)
    expect(mech.hasAttribute('data-build')).toBe(true)
    expect(mech.querySelector('figcaption [data-active]')!.textContent).toMatch(/^Fig\. 1\.2 The built vehicle/)
    // electrical: the photo goes close to the step's callout, which is marked
    fire(steps('electrical')[1], true)
    const elec = container.querySelector('#electrical figure')!
    expect(elec.querySelector('.ep-elec__mark[data-on]')!.textContent).toBe('2')
    expect(elec.querySelector('figcaption')!.textContent).toMatch(/^Fig\. 2\.2/)
    // software: the role being read lit, those before it done
    fire(steps('software')[2], true)
    const loop = container.querySelector('#software .ep-loop')!
    expect([...loop.querySelectorAll('.ep-loop__step')].map((s) => (s.hasAttribute('data-on') ? 'on' : s.hasAttribute('data-done') ? 'done' : '-'))).toEqual(['done', 'done', 'on', '-'])
  })

  it("shapes each hotspot picture's box from its image's own size, so the hotspots stay on their parts at any width", async () => {
    const { container } = await show()
    const ratio = (sel: string) => container.querySelector<HTMLElement>(sel)!.style.getPropertyValue('--ep-ratio')
    expect(ratio('.ep-mech__plate')).toBe(String(ENGINEERING_MEDIA.cad.w / ENGINEERING_MEDIA.cad.h))
    expect(ratio('.ep-elec__picture')).toBe(String(ENGINEERING_MEDIA.workshop.w / ENGINEERING_MEDIA.workshop.h))
    // (no image's proportions written into the stylesheet a second time)
    const css = fs.readFileSync(path.resolve(__dirname, 'engineering.css'), 'utf8')
    expect(css).not.toMatch(/660 \/ 470|1066 \/ 570/)
  })

  it("captions every figure (Fig. chapter.number), and marks the software diagram conceptual", async () => {
    const { container } = await show()
    const figs = [...container.querySelectorAll('section[data-chapter] figure')]
    expect(figs.length).toBeGreaterThanOrEqual(4)
    for (const f of figs) expect(f.querySelector('figcaption')?.textContent).toMatch(/^Fig\. [1-4]\.\d/)
    expect(container.querySelector('#software figcaption')?.textContent).toMatch(/Conceptual/)
  })

  it("shows the team's own CAD render and workshop photo, and renders of the model, each described, sized, loaded in turn", async () => {
    const { container } = await show()
    const imgs = [...container.querySelectorAll('img')]
    const srcs = imgs.map((i) => i.getAttribute('src'))
    expect(srcs).toContain('/media/engineering/cad-design.webp')
    expect(srcs).toContain('/media/engineering/workshop.webp')
    for (const img of imgs) {
      const src = img.getAttribute('src')!
      expect(src).toMatch(/^\/media\/(engineering|vehicle)\/([a-z-]+|sequence\/(f\d{3}|lit-[a-z]+))\.webp$/)
      expect(fs.existsSync(path.resolve(__dirname, '../../../public', src.slice(1))), src).toBe(true)
      expect(Number(img.getAttribute('width'))).toBeGreaterThan(0)
      expect(Number(img.getAttribute('height'))).toBeGreaterThan(0)
      // (decorative: the closing water, and the lit overlays over an already described vehicle)
      if (img.closest('.ep-next') || img.classList.contains('ep-open__lit')) expect(img.getAttribute('alt')).toBe('')
      else expect(img.getAttribute('alt')!.length, src).toBeGreaterThan(30)
    }
    const hero = container.querySelector('.ep-open__poster')!
    expect(hero.getAttribute('loading')).toBe('eager')
    for (const img of imgs.filter((i) => i !== hero)) expect(img.getAttribute('loading')).toBe('lazy')
    // the renders qualified once, where the first one is
    expect((container.textContent!.match(/3D visualization/g) ?? []).length).toBe(1)
  })

  it("does not repeat the Vehicle page's exploded view, thruster diagram or specifications", async () => {
    const { container } = await show()
    const srcs = [...container.querySelectorAll('img')].map((i) => i.getAttribute('src'))
    expect(srcs.some((s) => /wailord-(exploded|top|hero)/.test(s!))).toBe(false)
    expect(container.querySelectorAll('dl.vp-specs__list, .vp-arch, .vp-prop')).toHaveLength(0)
  })

  it('invents nothing: no figures, units, part numbers, materials, sensors, frameworks or results', async () => {
    const { container } = await show()
    const text = container.querySelector('main')!.textContent!
    expect(text).not.toMatch(/lorem|TODO|TBD|\b\d+(\.\d+)?\s?(kg|g|m|mm|cm|in|lb|V|A|W|Wh|mAh|Hz|fps|%|psi|bar|°)\b/i)
    expect(text).not.toMatch(/\b(?:Jetson|Raspberry|Arduino|NVIDIA|ROS|Python|OpenCV|PyTorch|YOLO|Blue Robotics|T200|DVL|IMU|sonar|lidar|hydrophone|battery|batteries|lithium|LiPo|aluminium|aluminum|acrylic|carbon|steel|ABS|PLA|PETG|award|winner|placed)\b|C\+\+/i)
    for (const a of container.querySelectorAll('main a')) expect(a.getAttribute('href')).toMatch(/^(\/[a-z]*|#[a-z]+)$/)
  })

  it("draws its integration map from the documented connections, each link between two of its parts", () => {
    const ids = NODES.map((n) => n.id)
    for (const l of LINKS) {
      expect(ids).toContain(l.from)
      expect(ids).toContain(l.to)
    }
    for (const d of DISCIPLINES) {
      for (const n of d.links) expect(LINKS.map((l) => l.n)).toContain(n)
      for (const id of d.nodes) expect(ids).toContain(id)
    }
    expect(DISCIPLINES.map((d) => d.label)).toEqual(['Mechanical', 'Electrical', 'Software & autonomy'])
  })

  it('lets a discipline be chosen on the map (one at a time, Escape for all), showing its parts and connections', async () => {
    const { container } = await show()
    const fig = container.querySelector<HTMLElement>('#integration')!
    const group = within(fig).getByRole('group', { name: 'Disciplines' })
    const buttons = within(group).getAllByRole('button')
    expect(buttons.map((b) => b.textContent)).toEqual(['All', 'Mechanical', 'Electrical', 'Software & autonomy'])
    expect(buttons[0].getAttribute('aria-pressed')).toBe('true')
    const on = (sel: string) => [...fig.querySelectorAll(`${sel}[data-on]`)].map((e) => e.getAttribute('data-id'))
    // every connection listed in words, whatever is chosen
    expect(fig.querySelectorAll('.ep-map__list li')).toHaveLength(LINKS.length)
    fireEvent.click(buttons[1])
    expect(buttons.map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false', 'false'])
    expect(on('.ep-map__node').sort()).toEqual(['frame', 'housings', 'thrusters'])
    expect(on('.ep-map__list li').sort()).toEqual(['3', '4', '5'])
    fireEvent.click(buttons[3])
    // software reaches the thrusters through the electronics: the whole path is lit, the electronics with it
    expect(on('.ep-map__node').sort()).toEqual(['electronics', 'software', 'thrusters'])
    expect(on('.ep-map__lines line').sort()).toEqual(['1', '2'])
    expect(on('.ep-map__badge').sort()).toEqual(['1', '2'])
    expect(on('.ep-map__list li').sort()).toEqual(['1', '2'])
    // the chosen discipline's summary: all of them in the same place, only one shown
    const shown = fig.querySelectorAll('.ep-map__about > [data-active]')
    expect(shown).toHaveLength(1)
    expect(shown[0].textContent).toContain(DISCIPLINES[2].text)
    fireEvent.keyDown(buttons[3], { key: 'Escape' })
    expect(buttons[0].getAttribute('aria-pressed')).toBe('true')
    expect(on('.ep-map__node')).toEqual([])
  })

  it('changes the map only when a discipline is chosen (click, tap or keyboard), never on hover, so the filters and the map always agree', async () => {
    const { container } = await show()
    const fig = container.querySelector<HTMLElement>('#integration')!
    const buttons = within(within(fig).getByRole('group', { name: 'Disciplines' })).getAllByRole('button')
    const state = () => ({
      pressed: buttons.filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.textContent),
      marked: buttons.filter((b) => b.hasAttribute('data-on')).map((b) => b.textContent),
      summary: fig.querySelector('.ep-map__about > [data-active]')!.getAttribute('data-for'),
      nodes: [...fig.querySelectorAll('.ep-map__node[data-on]')].map((e) => e.getAttribute('data-id')).sort(),
      legend: [...fig.querySelectorAll('.ep-map__list li[data-on]')].map((e) => e.getAttribute('data-id')),
    })
    const all = state()
    expect(all).toEqual({ pressed: ['All'], marked: [], summary: 'all', nodes: [], legend: [] })
    // a mouse over another discipline previews nothing, chosen or not
    fireEvent.pointerEnter(buttons[1], { pointerType: 'mouse' })
    expect(state()).toEqual(all)
    fireEvent.click(buttons[2])
    const electrical = state()
    expect(electrical).toEqual({ pressed: ['Electrical'], marked: [], summary: 'electrical', nodes: ['electronics'], legend: ['1', '2', '3'] })
    fireEvent.pointerEnter(buttons[3], { pointerType: 'mouse' })
    fireEvent.pointerLeave(buttons[3], { pointerType: 'mouse' })
    expect(state()).toEqual(electrical)
    // native buttons: Enter and Space choose (as a click), Escape goes back to all of them
    expect(buttons.every((b) => b.tagName === 'BUTTON' && b.getAttribute('type') === 'button')).toBe(true)
    fireEvent.keyDown(buttons[2], { key: 'Escape' })
    expect(state()).toEqual(all)
  })

  it("quotes the approved stages of the work (design, integrate, validate) and names the disciplines the copy names", async () => {
    const { container } = await show()
    const stages = [...container.querySelectorAll('.ep-stages li')]
    expect(stages.map((s) => s.querySelector('h3')!.textContent)).toEqual(BEYOND.columns.map((c) => c.title))
    stages.forEach((s, i) => expect(s.textContent).toContain(BEYOND.columns[i].body))
    const software = container.querySelector('#software')!.textContent!
    for (const name of ['Controls', 'Autonomy', 'Computer vision']) expect(software).toContain(name)
    expect(container.querySelector('.ep-open__release')!.textContent).toContain(BEYOND.body)
  })

  it('ends with the way on to Competition', async () => {
    const { container } = await show()
    expect(container.querySelector('.ep-next a')!.getAttribute('href')).toBe('/competition')
    expect(container.querySelector('.ep-next')!.textContent).toContain(HOME_CHAPTERS.find((c) => c.id === 'competition')!.index)
  })

  it('keeps focus visible, offsets chapters below the bars, and stops all motion when reduced motion is asked for', () => {
    const css = fs.readFileSync(path.resolve(__dirname, 'engineering.css'), 'utf8')
    expect(css).toMatch(/\.ep-chapter \{[^}]*scroll-margin-top/)
    expect(css).toMatch(/\.ep-bar \{[^}]*position: sticky/)
    // the opening pins its stage (never the page) and the chapters hold their figures
    expect(css).toMatch(/\.ep-open__stage \{[^}]*position: sticky/)
    expect(css).toMatch(/\.ep-steps__figure \{[^}]*position: sticky/)
    expect(css).toMatch(/:focus-visible \{ outline: 2px solid/)
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*\.ep-page \*, \.ep-page \*::before, \.ep-page \*::after \{ animation: none !important; transition: none !important; \}/)
  })
})
