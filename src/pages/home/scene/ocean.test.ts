import { describe, expect, it } from 'vitest'
import { GRID, maxCrest, OCEAN_GLSL, oceanHeight, oceanOffset, SPACING, TERMS, waveFade } from './ocean'

describe('ocean surface', () => {
  it('keeps the waves small: crests under 5 cm and no looping (overhanging) crests', () => {
    expect(maxCrest(1)).toBeGreaterThan(0.025)
    expect(maxCrest(1)).toBeLessThan(0.05)
    expect(TERMS.reduce((s, w) => s + w.q * w.k * w.amp, 0)).toBeLessThan(0.5)
  })

  it('keeps moving on its own: the height at a fixed point changes over time', () => {
    const hs = [0, 0.25, 0.5, 0.75, 1].map((t) => oceanHeight(1.2, -2.5, t))
    expect(Math.max(...hs) - Math.min(...hs)).toBeGreaterThan(0.005)
  })

  it('inverts the Gerstner displacement: the height at a displaced point is that point’s height', () => {
    for (const [x, z, t] of [[0.4, -2, 0.3], [-1.5, -3.2, 7.1], [2.2, -1.1, 12.4]]) {
      const o = oceanOffset(x, z, t)
      expect(oceanHeight(x + o[0], z + o[2], t)).toBeCloseTo(o[1], 3)
    }
  })

  it('never goes above its bound', () => {
    for (let i = 0; i < 400; i++) {
      const x = Math.sin(i * 1.7) * 4
      const z = -Math.abs(Math.cos(i * 0.9)) * 6 - 0.5
      expect(oceanHeight(x, z, i * 0.137)).toBeLessThanOrEqual(maxCrest(Math.hypot(x, z)) + 1e-9)
    }
  })

  it('fades each wave out where the mesh is too coarse to carry it (no far-field aliasing)', () => {
    for (const w of TERMS) {
      expect(waveFade(w.length, 0.5)).toBe(1)
      const r = w.length / 3 / SPACING
      expect(waveFade(w.length, r * 1.01)).toBe(0)
    }
    expect(maxCrest(GRID.outer)).toBe(0)
  })

  it('bakes the same wave table into the GLSL', () => {
    expect(OCEAN_GLSL).toContain(`const int OCEAN_N = ${TERMS.length};`)
    expect(OCEAN_GLSL.match(/vec4\(/g)!.length).toBeGreaterThanOrEqual(TERMS.length * 2)
    expect(OCEAN_GLSL).not.toMatch(/NaN|undefined/)
  })
})
