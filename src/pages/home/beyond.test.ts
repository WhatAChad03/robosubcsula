import { describe, expect, it } from 'vitest'
import { BEYOND_HOLD_VH, BEYOND_REVEAL, beyondReveal, COVER, coverLook, coverProgress, mixRgb, NAV_BAR_PX, NAV_FADE, navBacking, navOverDark, navToSection } from './beyond'
import { rawScroll } from './scene/dive'

// a 900px-tall window: the dive's five stages are one screen each, its scroll ends at the bottom of the last (Team)
const vh = 900
const diveEnd = 5 * vh
const sectionTop = diveEnd + (BEYOND_HOLD_VH / 100) * vh // after Stage 5's reading hold
const pageHeight = sectionTop + vh // the section is at least a screen tall
const range = (a: number, b: number, n = 400) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n)

describe('after the dive: its own scroll range', () => {
  it("leaves the dive's progress exactly as it was: read against the bottom of its last stage, not the longer page", () => {
    // each stage still rests at i/4, at the same scroll, with the section after the dive on the page
    for (let i = 0; i <= 4; i++) expect(rawScroll(i * vh, diveEnd, vh)).toBe(i / 4)
    // and every scroll position through the dive gives the value the five-screen page gave
    for (const y of range(0, 4 * vh)) expect(rawScroll(y, diveEnd, vh)).toBe(rawScroll(y, 5 * vh, vh))
    // (read against the whole page instead, Stage 5 would no longer be reached at its scroll: what this avoids)
    expect(rawScroll(4 * vh, pageHeight, vh)).toBeLessThan(1)
    // past the dive the progress holds at 1: Stage 5 settled, through the hold and under the section
    for (const y of range(4 * vh, pageHeight - vh)) expect(rawScroll(y, diveEnd, vh)).toBe(1)
  })

  it('keeps the section off the screen, and Stage 5 untouched, until Stage 5 has settled and had its reading hold', () => {
    expect(BEYOND_HOLD_VH).toBeGreaterThanOrEqual(30)
    expect(BEYOND_HOLD_VH).toBeLessThanOrEqual(40)
    const holdEnd = sectionTop - vh // the section's top reaches the bottom of the window here
    expect(holdEnd - 4 * vh).toBe((BEYOND_HOLD_VH / 100) * vh)
    for (const y of range(0, holdEnd)) {
      expect(coverProgress(y, sectionTop, vh)).toBe(0)
      expect(sectionTop - y).toBeGreaterThanOrEqual(vh) // its top at or below the bottom of the window
      expect(coverLook(coverProgress(y, sectionTop, vh))).toEqual({ scale: 1, dim: 0, blur: 0, radius: COVER.radius })
    }
  })

  it('has its own progress, normalized over exactly one screen of scroll from where the section enters', () => {
    const enter = sectionTop - vh
    expect(coverProgress(enter, sectionTop, vh)).toBe(0)
    expect(coverProgress(enter + vh / 2, sectionTop, vh)).toBe(0.5)
    expect(coverProgress(sectionTop, sectionTop, vh)).toBe(1)
    // the same at any window height and wherever the section is: only the scroll relative to it counts
    for (const [h, top] of [[700, 4000], [1080, 9000], [1440, 7777]]) {
      for (const k of [0, 0.2, 0.5, 0.8, 1]) expect(coverProgress(top - h + k * h, top, h)).toBeCloseTo(k, 12)
    }
    // the section's top on screen goes from the bottom of the window to its top with the progress, one for one
    for (const y of range(enter, sectionTop)) expect(sectionTop - y).toBeCloseTo(vh * (1 - coverProgress(y, sectionTop, vh)), 9)
  })

  it('clamps at 0 before it and at 1 after it', () => {
    for (const y of [-500, 0, 2 * vh, sectionTop - vh - 1]) expect(coverProgress(y, sectionTop, vh)).toBe(0)
    for (const y of [sectionTop, sectionTop + 1, sectionTop + 10 * vh]) expect(coverProgress(y, sectionTop, vh)).toBe(1)
    expect(coverProgress(100, 50, 0)).toBe(0)
    expect(coverLook(-1)).toEqual(coverLook(0))
    expect(coverLook(2)).toEqual(coverLook(1))
    expect(beyondReveal(-1)).toEqual(beyondReveal(0))
    expect(beyondReveal(2)).toEqual(beyondReveal(1))
  })

  it('comes back to exactly the same state at the same scroll, forward or in reverse, slow or in one jump', () => {
    const at = (y: number) => {
      const t = coverProgress(y, sectionTop, vh)
      return { t, look: coverLook(t), copy: beyondReveal(t), nav: navToSection(t) }
    }
    const ys = range(4 * vh, pageHeight - vh, 240)
    const forward = ys.map(at)
    const back = [...ys].reverse().map(at).reverse()
    expect(back).toEqual(forward)
    // a jump (from the top of the page, or back from far past the section) lands on the state the slow scroll reached
    for (const i of [0, 60, 120, 180, 240]) expect(at(ys[i])).toEqual(forward[i])
  })
})

describe("Stage 5's response and the section's corners", () => {
  it('starts at exactly nothing (Stage 5 as approved) and ends at the full treatment', () => {
    expect(coverLook(0)).toEqual({ scale: 1, dim: 0, blur: 0, radius: COVER.radius })
    expect(coverLook(1)).toEqual({ scale: COVER.scale, dim: COVER.dim, blur: COVER.blur, radius: 0 })
    expect(COVER.scale).toBeGreaterThanOrEqual(0.98)
    expect(COVER.blur).toBeGreaterThanOrEqual(6)
    expect(COVER.blur).toBeLessThanOrEqual(8)
    expect(COVER.radius).toBeGreaterThanOrEqual(28)
    expect(COVER.radius).toBeLessThanOrEqual(40)
  })

  it('moves monotonically, without overshoot, and keeps the corners round while the section rises', () => {
    let prev = coverLook(0)
    for (const t of range(0, 1)) {
      const l = coverLook(t)
      expect(l.scale).toBeLessThanOrEqual(prev.scale)
      expect(l.dim).toBeGreaterThanOrEqual(prev.dim)
      expect(l.blur).toBeGreaterThanOrEqual(prev.blur)
      expect(l.radius).toBeLessThanOrEqual(prev.radius)
      expect(l.scale).toBeGreaterThanOrEqual(COVER.scale)
      expect(l.blur).toBeLessThanOrEqual(COVER.blur)
      if (t <= COVER.flatten[0]) expect(l.radius).toBe(COVER.radius)
      prev = l
    }
  })
})

describe("the section's copy", () => {
  it('brings the label and its waterline in early, the headline once there is room for it, then the body, all in by 68%', () => {
    const r = beyondReveal
    // nothing on the first narrow strip
    for (const t of range(0, BEYOND_REVEAL.label[0])) expect([r(t).label.opacity, r(t).title.opacity, r(t).body.opacity]).toEqual([0, 0, 0])
    // the label (and the rule, part of it) from 15–20%, clearly there by 28%
    expect(BEYOND_REVEAL.label[0]).toBeGreaterThanOrEqual(0.15)
    expect(BEYOND_REVEAL.label[0]).toBeLessThanOrEqual(0.2)
    expect(r(0.28).label.opacity).toBe(1)
    // the headline from 28–32%, never whole on a narrow strip, substantially readable by 50%
    expect(BEYOND_REVEAL.title[0]).toBeGreaterThanOrEqual(0.28)
    expect(BEYOND_REVEAL.title[0]).toBeLessThanOrEqual(0.32)
    for (const t of range(0, 0.35)) expect(r(t).title.opacity).toBeLessThan(0.2)
    expect(r(0.5).title.opacity).toBeGreaterThan(0.9)
    // the body from 45–50%, done by 65–68%
    expect(BEYOND_REVEAL.body[0]).toBeGreaterThanOrEqual(0.45)
    expect(BEYOND_REVEAL.body[0]).toBeLessThanOrEqual(0.5)
    expect(BEYOND_REVEAL.body[1]).toBeGreaterThanOrEqual(0.65)
    expect(BEYOND_REVEAL.body[1]).toBeLessThanOrEqual(0.68)
    for (const t of range(0.68, 1)) expect([r(t).label, r(t).title, r(t).body]).toEqual([{ opacity: 1, shift: 0 }, { opacity: 1, shift: 0 }, { opacity: 1, shift: 0 }])
    // the three columns last, once the body is nearly in, and fully in well before the section covers
    expect(BEYOND_REVEAL.columns[0]).toBeGreaterThan(BEYOND_REVEAL.body[0])
    expect(BEYOND_REVEAL.columns[1]).toBeLessThanOrEqual(0.8)
    for (const t of range(0, BEYOND_REVEAL.columns[0])) expect(r(t).columns.opacity).toBe(0)
    for (const t of range(BEYOND_REVEAL.columns[1], 1)) expect(r(t).columns).toEqual({ opacity: 1, shift: 0 })
  })

  it('comes up label → headline → body → columns, each rising a little into place, with no blur and nothing word by word', () => {
    const first = (k: 'label' | 'title' | 'body' | 'columns') => range(0, 1).find((t) => beyondReveal(t)[k].opacity > 0)!
    expect(first('label')).toBeLessThan(first('title'))
    expect(first('title')).toBeLessThan(first('body'))
    expect(first('body')).toBeLessThan(first('columns'))
    let prev = beyondReveal(0)
    for (const t of range(0, 1)) {
      const r = beyondReveal(t)
      for (const k of ['label', 'title', 'body', 'columns'] as const) {
        expect(Object.keys(r[k]).sort()).toEqual(['opacity', 'shift'])
        expect(r[k].opacity).toBeGreaterThanOrEqual(prev[k].opacity)
        expect(r[k].shift).toBeLessThanOrEqual(prev[k].shift)
        expect(r[k].shift).toBeGreaterThanOrEqual(0)
        expect(r[k].shift).toBeLessThanOrEqual(BEYOND_REVEAL.rise)
      }
      prev = r
    }
  })

  it("crossfades the navbar from the underwater white to navy over the last stretch of the cover, continuously", () => {
    const WHITE = 'rgb(244, 248, 255)'
    const INK = 'rgb(12, 34, 80)'
    expect(NAV_FADE[1] - NAV_FADE[0]).toBeGreaterThanOrEqual(0.08)
    expect(NAV_FADE[1] - NAV_FADE[0]).toBeLessThanOrEqual(0.12)
    expect(NAV_FADE[1]).toBe(1)
    // untouched (the exact approved colour) until the pale surface reaches the navbar; exactly navy when it covers
    for (const t of range(0, NAV_FADE[0])) expect(mixRgb(WHITE, INK, navToSection(t))).toBe(WHITE)
    expect(mixRgb(WHITE, INK, navToSection(1))).toBe(INK)
    // no jump: over the fade, every scroll step moves each channel by only a little, one way
    const ts = range(NAV_FADE[0], 1, 600)
    const ch = ts.map((t) => (/rgb\((\d+), (\d+), (\d+)\)/.exec(mixRgb(WHITE, INK, navToSection(t)))!).slice(1).map(Number))
    for (let i = 1; i < ch.length; i++) for (let c = 0; c < 3; c++) {
      expect(ch[i][c]).toBeLessThanOrEqual(ch[i - 1][c])
      expect(ch[i - 1][c] - ch[i][c]).toBeLessThanOrEqual(2)
    }
    expect(new Set(ch.map((x) => x.join())).size).toBeGreaterThan(100) // many in-between colours, not a switch
    // in reverse, the exact opposite
    expect([...ts].reverse().map(navToSection).reverse()).toEqual(ts.map(navToSection))
    // from whichever colour the frame gave (navy over the sunlit surface stays navy)
    expect(mixRgb(INK, INK, 0.5)).toBe(INK)
  })
})

describe('the navbar after the cover, as the page scrolls on', () => {
  it('takes no backing up to the moment Beyond covers, then fades one in over a short scroll, reversibly', () => {
    const top = 6000
    for (const y of range(0, top)) expect(navBacking(y, top)).toBe(0)
    expect(navBacking(top + NAV_BAR_PX / 2, top)).toBe(0.5)
    for (const y of range(top + NAV_BAR_PX, top + 3000)) expect(navBacking(y, top)).toBe(1)
    expect(NAV_BAR_PX).toBeLessThanOrEqual(64)
    const ys = range(top - 100, top + 100, 200)
    expect([...ys].reverse().map((y) => navBacking(y, top)).reverse()).toEqual(ys.map((y) => navBacking(y, top)))
    expect(navBacking(5000, Infinity)).toBe(0)
  })

  it("crossfades to the index's colours only as its top edge passes behind the bar: a boundary, not a transition", () => {
    const [barTop, barBottom] = [0, 80]
    // below the bar: untouched; above it: done
    for (const edge of [900, 400, 81, 80]) expect(navOverDark(edge, barTop, barBottom)).toBe(0)
    for (const edge of [0, -1, -400]) expect(navOverDark(edge, barTop, barBottom)).toBe(1)
    // across the bar, with the edge, one for one (no time, no easing): over the bar's own height of scroll
    expect(navOverDark(40, barTop, barBottom)).toBe(0.5)
    let prev = 0
    for (let edge = 80; edge >= 0; edge--) {
      const k = navOverDark(edge, barTop, barBottom)
      expect(k).toBeGreaterThanOrEqual(prev)
      expect(k - prev).toBeLessThanOrEqual(1 / 80 + 0.001) // (to the 0.001 the value is rounded to)
      prev = k
    }
    expect(navOverDark(Infinity, barTop, barBottom)).toBe(0)
    expect(navOverDark(10, 0, 0)).toBe(0)
  })
})
