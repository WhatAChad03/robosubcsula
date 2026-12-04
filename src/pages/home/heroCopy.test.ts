import { describe, expect, it } from 'vitest'
import { HERO_COPY, HERO_FADE, heroFade, NAV_SWITCH, navTone } from './heroCopy'

describe('Hero copy for /realtime-water-test', () => {
  it('has the approved wording and heading lines, its links leading to the Vehicle and Engineering pages', () => {
    expect(HERO_COPY.eyebrow).toBe('CAL STATE LA • ROBOSUB COMPETITION TEAM')
    expect(HERO_COPY.heading).toEqual(['ENGINEERING', 'AUTONOMY BENEATH', 'THE SURFACE.'])
    expect(HERO_COPY.body).toBe('RoboSubLA designs, builds and tests autonomous underwater vehicles at Cal State LA.')
    expect(HERO_COPY.primary.label).toBe('EXPLORE THE VEHICLE')
    expect(HERO_COPY.secondary.label).toBe('OUR ENGINEERING')
    expect([HERO_COPY.primary.href, HERO_COPY.secondary.href]).toEqual(['/vehicle', '/engineering'])
  })

  it('is fully shown at visual progress 0 and until the sub begins its dive', () => {
    for (const p of [0, 0.005, HERO_FADE.start]) expect(heroFade(p)).toEqual({ opacity: 1, shift: 0 })
  })

  it('fades and rises out smoothly as the sub begins diving, gone before it travels off', () => {
    let prev = heroFade(HERO_FADE.start)
    for (let p = HERO_FADE.start; p <= HERO_FADE.end + 1e-9; p += 0.0005) {
      const f = heroFade(p)
      expect(f.opacity).toBeLessThanOrEqual(prev.opacity + 1e-12) // only ever fading
      expect(prev.opacity - f.opacity).toBeLessThan(0.02) // no jumps
      expect(f.shift).toBeLessThanOrEqual(prev.shift + 1e-12) // only ever rising
      prev = f
    }
    for (const p of [HERO_FADE.end, 0.1, 0.5, 1]) expect(heroFade(p).opacity).toBe(0)
    // the sub's descent starts at 1.5% and its travel at 4.5% of the visual progress (diveCurves)
    expect(HERO_FADE.start).toBeLessThanOrEqual(0.015)
    expect(HERO_FADE.end).toBeGreaterThan(0.045)
    expect(HERO_FADE.end).toBeLessThan(0.08)
  })

  it('shows the navigation in solid navy or solid white only, switching once at the contrast crossover', () => {
    const navy = 'rgb(12, 34, 80)'
    const white = 'rgb(244, 248, 255)'
    // by how much of the strip behind the letters is under the lens's waterline in the frame: white once the strip's
    // brightness (pale air view luma 220, water view 96, mixed in linear light) is past the point where white reads
    // better than navy (luma about 124)
    expect(NAV_SWITCH).toBeGreaterThan(0.75)
    expect(NAV_SWITCH).toBeLessThan(0.95)
    for (let i = 0; i <= 1000; i++) {
      const f = i / 1000
      const t = navTone(f)
      // one of the two solid colours, nothing in between, and nothing drawn around the letters
      expect(t.color).toBe(f < NAV_SWITCH ? navy : white)
      expect(Object.keys(t)).toEqual(['color'])
    }
  })

  it('lands exactly on fully shown and fully gone (no lingering, invisible but focusable copy)', () => {
    expect(heroFade(HERO_FADE.end - 1e-7)).toEqual({ opacity: 0, shift: -48 })
    expect(heroFade(HERO_FADE.start + 1e-7).opacity).toBe(1)
  })
})
