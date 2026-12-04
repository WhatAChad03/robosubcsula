import fs from 'fs'
import path from 'path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BOOT_COPY_ID, BOOT_STILLS, BOOT_TONES, bootMode, FADE_MS, stillQuery, stillSize } from './pages/home/bootPoster'
import { NAV_LINKS } from './content/copy'
import { HERO_COPY } from './pages/home/heroCopy'

const html = fs.readFileSync(path.resolve(__dirname, '../index.html'), 'utf8')

describe('index.html', () => {
  it('loads Google Fonts without blocking the page: a stalled font server must not hold back the app', () => {
    const links = [...html.replace(/<noscript>[\s\S]*?<\/noscript>/g, '').matchAll(/<link\b[^>]*>/g)].map((m) => m[0])
    const fonts = links.filter((l) => /fonts\.googleapis\.com\/css2/.test(l))
    expect(fonts).toHaveLength(1)
    expect(fonts[0]).toMatch(/rel="stylesheet"/)
    expect(fonts[0]).toMatch(/media="print"/)
    expect(fonts[0]).toMatch(/onload="this\.media='all'"/)
    expect(fonts[0]).toMatch(/display=swap/)
    // and without JavaScript, the fonts as an ordinary stylesheet
    expect(html).toMatch(/<noscript><link rel="stylesheet" href="https:\/\/fonts\.googleapis\.com\/css2[^"]*display=swap" \/><\/noscript>/)
    // no other external stylesheet in the head
    expect(links.filter((l) => /rel="stylesheet"/.test(l) && !/fonts\.googleapis/.test(l))).toEqual([])
  })
})

describe("index.html: the animated homepage's loading picture (see pages/home/bootPoster)", () => {
  const script = html.match(/<script>([\s\S]*?)<\/script>/)![1]
  const style = html.match(/<style>([\s\S]*?)<\/style>/)![1]
  // a screen for the script: width, height, reduced motion (the media queries it asks, answered as a browser would)
  const answer = (q: string, width: number, height: number, reduced: boolean) => {
    const num = (re: RegExp) => [...q.matchAll(re)].map((m) => (m[2] ? +m[1] / +m[2] : +m[1]))
    if (num(/min-width:\s*(\d+)px/g).some((v) => width < v)) return false
    if (num(/min-height:\s*(\d+)px/g).some((v) => height < v)) return false
    if (num(/max-height:\s*(\d+)px/g).some((v) => height > v)) return false
    if (num(/min-aspect-ratio:\s*(\d+)\/(\d+)/g).some((v) => width / height < v)) return false
    if (num(/max-aspect-ratio:\s*(\d+)\/(\d+)/g).some((v) => width / height > v)) return false
    if (/prefers-reduced-motion:\s*no-preference/.test(q) && reduced) return false
    return true
  }
  const run = (url: string, { width = 1440, height = 900, reduced = false, state = null as unknown } = {}) => {
    const d = document.documentElement
    d.removeAttribute('data-boot'); d.removeAttribute('data-still'); d.style.removeProperty('--boot-tone')
    document.head.querySelectorAll('link[rel="preload"]').forEach((l) => l.remove())
    history.replaceState(state, '', url)
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: answer(q, width, height, reduced) }))
    vi.stubGlobal('innerHeight', height)
    new Function(script)()
    vi.unstubAllGlobals()
    return {
      boot: d.getAttribute('data-boot'),
      still: d.hasAttribute('data-still'),
      tone: d.style.getPropertyValue('--boot-tone') || null,
      preload: [...document.head.querySelectorAll<HTMLLinkElement>('link[rel="preload"]')].map((l) => [l.getAttribute('as'), l.getAttribute('href'), l.getAttribute('fetchpriority')]),
    }
  }
  afterEach(() => {
    const d = document.documentElement
    d.removeAttribute('data-boot'); d.removeAttribute('data-still'); d.style.removeProperty('--boot-tone')
    document.head.querySelectorAll('link[rel="preload"]').forEach((l) => l.remove())
    history.replaceState(null, '', '/')
  })
  const file = (n: string) => `/media/hero-loading-${n}.webp`

  it('puts a Hero still up on the homepage at every desktop shape (never a flat colour), preloading only that one', () => {
    const cases = [
      [1024, 768, '4x3'], [1280, 1024, '5x4'], [1366, 768, '16x9'], [1440, 900, '16x10'], [1920, 1080, '16x9'], [2560, 1080, '64x27'],
      [1470, 695, '1470x695'], [1235, 695, '16x9'], [1112, 695, '16x10'], [1920, 969, '1920x969'], [1920, 937, '1920x969'],
      [2560, 1300, '2560x1313'], [1728, 990, '1728x990'], [1440, 790, '16x9'], [1366, 657, '1920x969'], [3440, 1440, '64x27'],
      [1000, 1000, '5x4'], [3840, 1000, '64x27'],
    ] as const
    for (const [w, h, n] of cases) {
      expect(run('/', { width: w, height: h }), `${w}×${h}`).toEqual({ boot: 'poster', still: true, tone: null, preload: [['image', file(n), 'high']] })
    }
    expect(run('/#top', { width: 1920, height: 1080 }).preload).toEqual([['image', file('16x9'), 'high']])
    expect(run('/realtime-water-test?debug=1').boot).toBe('poster')
    expect(run('/index.html').boot).toBe('poster')
  })

  it('takes the widest still not wider than the screen (so it always covers), with a hair of slack', () => {
    for (let i = 1; i < BOOT_STILLS.length; i++) {
      const s = BOOT_STILLS[i], below = BOOT_STILLS[i - 1]
      const a = s.w / s.h
      // at its own shape (and a hair under it), this still; clearly under it, the one below
      expect(run('/', { width: Math.round(1000 * a), height: 1000 }).preload[0][1]).toBe(s.file)
      expect(run('/', { width: Math.round(1000 * (a - 0.002)), height: 1000 }).preload[0][1]).toBe(s.file)
      expect(run('/', { width: Math.round(1000 * (a - 0.006)), height: 1000 }).preload[0][1]).toBe(below.file)
    }
  })

  it('never on another page, a narrow screen or with reduced motion (the static page keeps its own poster)', () => {
    const none = { boot: null, still: false, tone: null, preload: [] }
    for (const url of ['/vehicle', '/team?x=1', '/nope']) expect(run(url), url).toEqual(none)
    expect(run('/', { width: 820 })).toEqual(none)
    expect(run('/', { width: 390, height: 844 })).toEqual(none)
    expect(run('/', { reduced: true })).toEqual(none)
  })

  it("opens past the Hero on that stage's tone, with no still (a stage address, a saved place)", () => {
    expect(run('/#team')).toEqual({ boot: 'plain', still: false, tone: BOOT_TONES[4], preload: [] })
    expect(run('/#vehicle')).toEqual({ boot: 'plain', still: false, tone: BOOT_TONES[1], preload: [] })
    expect(run('/', { state: { y: 1800 } })).toEqual({ boot: 'plain', still: false, tone: BOOT_TONES[2], preload: [] })
  })

  it('agrees with bootPoster.ts (the same rule, the same stills, the same queries, the same tones)', () => {
    for (const [url, state] of [['/', null], ['/#top', null], ['/#team', null], ['/', { y: 900 }], ['/', { y: 0 }]] as const) {
      const u = new URL(url, 'http://x')
      expect(run(url, { state }).boot).toBe(bootMode(u.hash, state))
    }
    BOOT_STILLS.forEach((s, i) => {
      const rule = `html[data-still] body::before { background-image: url(${s.file}), url(data:image/webp;base64,`
      if (i === 0) expect(script).toContain(`var still = '${s.file}'`)
      else {
        expect(script).toContain(`['${stillQuery(s)}', '${s.file}']`)
        expect(style).toContain(`@media ${stillQuery(s)} {\n        ${rule}`)
      }
      expect(style).toContain(`); background-size: ${stillSize(s)}; }`)
      expect(fs.existsSync(path.resolve(__dirname, '../public', s.file.slice(1)))).toBe(true)
    })
    // drawn at the canvas's width, its 36% line on the screen's (the Hero sub's centre)
    expect(style).toContain("html[data-boot] body::before { background: #8aa7bc no-repeat left 36%; }")
    // squarer than the first still: sized to the height, the sub's centre (74% across) kept in place
    expect(style).toContain(`@media (max-aspect-ratio: ${Math.floor((BOOT_STILLS[0].w / BOOT_STILLS[0].h - 0.003) * 10000) - 1}/10000) {\n        html[data-still] body::before { background-position: 74% 36%; }`)
    expect(script).toContain(`[${BOOT_TONES.map((t) => `'${t}'`).join(', ')}]`)
    expect(style).toContain(`transition: opacity ${FADE_MS}ms`)
  })

  it('draws the still and the tone over the hidden canvas, under the page (z-index 1), both fading once the page is live', () => {
    expect(style).toMatch(/html\[data-boot\] body::before, html\[data-boot\] body::after \{[^}]*position: fixed; inset: 0; z-index: 1; pointer-events: none;/)
    expect(style).toMatch(/html\[data-boot='plain'\] body::before \{ opacity: 0; \}/)
    expect(style).toMatch(/html\[data-boot='plain'\] body::after \{ opacity: 1; \}/)
    expect(style).toMatch(/html\[data-boot\]:not\(\[data-live\]\) \.rw-canvas \{ opacity: 0; \}/)
    expect(style).toMatch(/html\[data-live\] body::before, html\[data-live\] body::after \{ opacity: 0; \}/)
    // the Hero's tone (the stills' mean colour) under it all at the Hero
    expect(style).toMatch(/html\[data-boot='poster'\] body, html\[data-boot='poster'\] \.rw-page \{ background: #8aa7bc; \}/)
    expect(BOOT_TONES[0]).toBe('#8aa7bc')
    // the static page's own poster is untouched
    expect(fs.existsSync(path.resolve(__dirname, '../public/media/wailord-scroll-poster.webp'))).toBe(true)
  })
})

describe("index.html: the Hero's copy and the navbar from the first paint (until the page's own replace them)", () => {
  const body = html.slice(html.indexOf('<body>'))
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const layer = doc.getElementById(BOOT_COPY_ID)!
  const text = (sel: string) => [...layer.querySelectorAll(sel)].map((e) => e.textContent)
  const norm = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ').trim()

  it('is a picture of them only: hidden from assistive technology, nothing in it to focus or follow, no duplicate ids', () => {
    expect(layer).not.toBeNull()
    expect(layer.parentElement!.tagName).toBe('BODY')
    expect(layer.getAttribute('aria-hidden')).toBe('true')
    expect(layer.hasAttribute('inert')).toBe(true)
    expect(layer.querySelectorAll('[href], button, input, select, textarea, [tabindex], [id], h1, h2')).toHaveLength(0)
  })

  it('says what the Hero and the navbar say, in their markup (the same classes, so the same type and place)', () => {
    expect(text('.nav.rw-nav > .nav__brand')).toEqual(['ROBOSUBLA'])
    expect(text('.nav.rw-nav > nav > ul.nav__links > li > a')).toEqual(NAV_LINKS.map((l) => l.label))
    expect(text('.rw-hero > p.eyebrow')).toEqual([HERO_COPY.eyebrow])
    expect(text('.rw-hero > .hero__title.rw-hero__title > span.rw-hero__line')).toEqual([...HERO_COPY.heading])
    expect(text('.rw-hero > p.hero__body')).toEqual([HERO_COPY.body])
    expect(text('.rw-hero > .hero__actions > a.btn')).toEqual([HERO_COPY.primary.label])
    expect(layer.querySelector('.rw-hero > .hero__actions > a.link-arrow')!.innerHTML).toBe(`${HERO_COPY.secondary.label} <span aria-hidden="true">→</span>`)
  })

  it("shows only while the Hero still is up (never at another stage, page or screen), with home.css's own rules for them", () => {
    const style = norm(body.match(/<style>([\s\S]*?)<\/style>/)![1])
    expect(style).toContain(`#${BOOT_COPY_ID} { display: none; }`)
    expect(style).toContain(`html[data-boot='poster'] #${BOOT_COPY_ID} { display: block; }`)
    // (after the app's stylesheet, as home.css is, so they win over the site's base rules in the same order)
    expect(body.indexOf('<style>')).toBeLessThan(body.indexOf(`id="${BOOT_COPY_ID}"`))
    const water = norm(fs.readFileSync(path.resolve(__dirname, 'pages/home/home.css'), 'utf8'))
    const rules = [...water.matchAll(/(?<=^|\} )(\.rw-(?:hero|nav)[^{]*\{[^}]*\})/g)].map((m) => m[1])
    expect(rules.length).toBeGreaterThanOrEqual(6)
    for (const r of rules) expect(style).toContain(r)
  })
})
