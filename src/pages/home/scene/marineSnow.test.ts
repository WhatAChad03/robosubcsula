import { Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { lampLevels } from './dive'
import { ambientOf, beamLight, DEFAULT_PATHS, flakeLight, SNOW, snowAt, snowLevel, seedSnow } from './marineSnow'

const range = (a: number, b: number, step = 0.0005) => Array.from({ length: Math.round((b - a) / step) + 1 }, (_, i) => a + i * step)

describe('Stage 4 marine snow: when it shows', () => {
  it('comes and goes with the Stage 4 headlights, on the visual progress alone', () => {
    for (const vp of range(0, 1)) expect(snowLevel(vp)).toBe(lampLevels(vp).lens)
  })

  it('is exactly zero through Stage 3 and its move into Stage 4, and gone before Stage 5 settles', () => {
    for (const vp of range(0, 0.684)) expect(snowLevel(vp)).toBe(0)
    const gone = range(0.75, 1).find((vp) => snowLevel(vp) === 0)!
    expect(gone).toBeLessThan(0.955) // Stage 5's rest
    for (const vp of range(gone, 1)) expect(snowLevel(vp)).toBe(0)
  })

  it('is full over the settled Stage 4 composition', () => {
    for (const vp of range(0.73, 0.8)) expect(snowLevel(vp)).toBe(1)
  })
})

describe('Stage 4 marine snow: what it is', () => {
  const flakes = seedSnow()

  it('is the same every time (seeded), in one modest batch', () => {
    expect(seedSnow()).toEqual(flakes)
    expect(flakes.count).toBe(SNOW.count)
    expect(SNOW.count).toBeLessThanOrEqual(4000) // one instanced draw of small quads
  })

  it('is mostly tiny soft specks with only a few slightly larger pieces, and nothing large', () => {
    const r = Array.from({ length: flakes.count }, (_, i) => flakes.size[i])
    const tiny = r.filter((x) => x <= 0.004).length / r.length
    const larger = r.filter((x) => x > 0.006).length / r.length
    expect(tiny).toBeGreaterThan(0.85)
    expect(larger).toBeGreaterThan(0)
    expect(larger).toBeLessThan(0.05)
    expect(Math.max(...r)).toBeLessThanOrEqual(0.009)
    // out of focus close to the lens they grow, but only so far: never a large bokeh disc
    expect(SNOW.blur.maxPx).toBeLessThanOrEqual(10)
  })

  it('fills many depths in front of the camera; in the dark only a sparse few show at all', () => {
    const z = Array.from({ length: flakes.count }, (_, i) => -flakes.pos[i * 3 + 2]).sort((a, b) => a - b)
    const q = (p: number) => z[Math.floor(p * (z.length - 1))]
    expect(q(0)).toBeLessThan(1) // some close to the lens
    expect(q(1)).toBeGreaterThan(10) // and some far beyond the sub (3 m)
    // seen unlit in a Stage 4 view (camera at y −14, looking −Z, 28° vertical, 16:10): only the few large enough to
    // show in the dark (the tiny ones all but vanish there)
    const tan = Math.tan((14 * Math.PI) / 180)
    let shows = 0
    let inView = 0
    for (let i = 0; i < flakes.count; i++) {
      const p = snowAt(flakes, i, 30)
      const d = -p.z
      if (!(d > 0.3 && Math.abs(p.y + 14) < d * tan && Math.abs(p.x) < d * tan * 1.6)) continue
      inView++
      if (ambientOf(flakes.size[i], flakes.field[i] > 0) > 0.1) shows++
    }
    expect(inView).toBeGreaterThan(500)
    expect(shows).toBeGreaterThan(8)
    expect(shows).toBeLessThan(80)
    // the dense field never shows in the dark
    for (let i = 0; i < SNOW.field; i++) expect(ambientOf(flakes.size[i], true)).toBe(0)
  })

  it('lays its dense field along the beams, from the lamps through the copy, as many per metre near the lamps as there', () => {
    // where each field flake sits along its beam's rest path (0–1 of the path) and how far off its axis
    const along: number[] = []
    for (let i = 0; i < flakes.count; i++) {
      if (!flakes.field[i]) continue
      const { lamp, dir, length } = DEFAULT_PATHS[flakes.field[i] - 1]
      const p = snowAt(flakes, i, 30)
      const v = p.clone().sub(lamp)
      const a = v.dot(dir)
      const off = v.addScaledVector(dir, -a).length()
      expect(off, `flake ${i}`).toBeLessThan(a * SNOW.path.slope + SNOW.path.r0 + SNOW.path.wander) // along the beam
      along.push(a / length)
    }
    expect(along.length).toBe(SNOW.field)
    // both beams have their share
    expect(flakes.field.filter((f) => f === 1).length).toBeCloseTo(SNOW.field * SNOW.upperShare, -1)
    expect(flakes.field.filter((f) => f === 2).length).toBeGreaterThan(SNOW.field * 0.3)
    // from by the lamps all the way out (the scene sets each path a little past its copy) …
    expect(Math.min(...along)).toBeLessThan(0.15)
    expect(Math.max(...along)).toBeGreaterThan(0.9)
    // … and no thinner per metre between the lamps and the copy than at it: the light visibly carries to the words
    const per = (a: number, b: number) => along.filter((x) => x >= a && x < b).length / (b - a)
    expect(per(0.15, 0.55)).toBeGreaterThan(per(0.6, 1.0))
    for (let i = 0; i < SNOW.field; i++) expect(flakes.size[i]).toBeLessThanOrEqual(0.0035) // all fine specks
  })

  it('shows plenty of them lit along the beams on screen', () => {
    const tan = Math.tan((14 * Math.PI) / 180)
    const lamps = DEFAULT_PATHS.map((p) => p.lamp)
    const dirs = DEFAULT_PATHS.map((p) => p.dir)
    let lit = 0
    for (let i = 0; i < flakes.count; i++) {
      const p = snowAt(flakes, i, 30)
      const d = -p.z
      const onScreen = d > 0.3 && Math.abs(p.y + 14) < d * tan && Math.abs(p.x) < d * tan * 1.6
      if (onScreen && p.alpha > 0.5 && beamLight(p, lamps, dirs, 0.65) * SNOW.gain > 0.15) lit++
    }
    expect(lit).toBeGreaterThan(100)
  })
})

describe('Stage 4 marine snow: how it moves', () => {
  const flakes = seedSnow()

  it('drifts slowly on the scene clock (so it moves while the scroll is paused, and never backward with it)', () => {
    let fastest = 0
    let moved = 0
    let measured = 0
    for (let i = 0; i < flakes.count; i++) {
      const a = snowAt(flakes, i, 40)
      const b = snowAt(flakes, i, 40.1)
      if (a.alpha === 0 || b.alpha === 0) continue // (wrapping round, out of sight)
      measured++
      const v = a.distanceTo(b) / 0.1
      fastest = Math.max(fastest, v)
      if (v > 0.002) moved++
    }
    expect(fastest).toBeLessThan(0.05) // m/s: slow
    expect(moved / measured).toBeGreaterThan(0.9) // but all of it drifts
    // a function of time and the flake alone: nothing about the scroll goes in
    expect(snowAt.length).toBe(3)
  })

  it('settles downward on average, swaying gently, and wraps out of sight (faded to nothing where it wraps)', () => {
    let down = 0
    let n = 0
    for (let i = 0; i < flakes.count; i++) {
      const dy = snowAt(flakes, i, 61).y - snowAt(flakes, i, 60).y
      if (Math.abs(dy) > 0.5) continue // (a wrap from the bottom of the volume to its top)
      down += dy
      n++
    }
    expect(down / n).toBeLessThan(0)
    for (let i = 0; i < 40; i++) {
      // step through a full wrap: the flake is invisible as it jumps
      let prev = snowAt(flakes, i, 0)
      for (let t = 0.25; t < 600; t += 0.25) {
        const p = snowAt(flakes, i, t)
        if (p.distanceTo(prev) > 0.15) {
          expect(prev.alpha).toBe(0)
          expect(p.alpha).toBe(0)
        }
        prev = p
      }
    }
  })
})

describe('Stage 4 marine snow: how it is lit', () => {
  const lamp = new Vector3(0, -14.3, -7)
  const ahead = new Vector3(1, 0.1, 0).normalize()

  it('brightens where a headlight beam passes through it and stays faint outside', () => {
    const inside = beamLight(new Vector3(0, -14.3, -7).addScaledVector(ahead, 2.5), [lamp], [ahead], 1)
    const outside = beamLight(new Vector3(0, -12, -7).addScaledVector(ahead, 2.5), [lamp], [ahead], 1)
    const behind = beamLight(new Vector3(0, -14.3, -7).addScaledVector(ahead, -1), [lamp], [ahead], 1)
    expect(inside).toBeGreaterThan(20 * Math.max(outside, 1e-6))
    expect(behind).toBe(0)
  })

  it('follows the beam as the cursor turns it: other flakes light up', () => {
    const p = new Vector3(0, -14.3, -7).addScaledVector(ahead, 3)
    const turned = new Vector3(1, 0.45, 0).normalize()
    expect(beamLight(p, [lamp], [ahead], 1)).toBeGreaterThan(5 * beamLight(p, [lamp], [turned], 1))
    const q = new Vector3(0, -14.3, -7).addScaledVector(turned, 3)
    expect(beamLight(q, [lamp], [turned], 1)).toBeGreaterThan(5 * beamLight(q, [lamp], [ahead], 1))
  })

  it('goes dark with the beams', () => {
    expect(beamLight(new Vector3(0, -14.3, -7).addScaledVector(ahead, 2.5), [lamp], [ahead], 0)).toBe(0)
  })

  it('reaches out with the beams as they come on: nothing past their front, all of it well behind it', () => {
    const at = (a: number, front: number) => beamLight(lamp.clone().addScaledVector(ahead, a), [lamp], [ahead], 1, undefined, { front: [front], copyDist: [Infinity] })
    expect(at(1.5, 1)).toBe(0)
    expect(at(0.5, 1)).toBe(beamLight(lamp.clone().addScaledVector(ahead, 0.5), [lamp], [ahead], 1))
    expect(at(0.8, 1)).toBeGreaterThan(0)
    expect(at(0.8, 1)).toBeLessThan(at(0.5, 1))
  })

  it('near the copy gives way to the haze: along each beam its flakes dim and soften smoothly, by the light, not a box', () => {
    const copy = 2
    const state = { front: [1e3], copyDist: [copy] }
    const ratio = (a: number, off = 0) => {
      const p = lamp.clone().addScaledVector(ahead, a).addScaledVector(new Vector3(-ahead.y, ahead.x, 0), off) // across the beam
      return flakeLight(p, [lamp], [ahead], 1, undefined, state).light / beamLight(p, [lamp], [ahead], 1)
    }
    const N = SNOW.nearCopy
    // untouched between the lamps and the copy's approach, then eased down smoothly to (1 − depth) at the copy
    for (const f of [0.2, 0.4, N.from]) expect(ratio(f * copy)).toBeCloseTo(1, 9)
    expect(ratio(copy)).toBeCloseTo(1 - N.depth, 9)
    let prev = 1
    for (let f = N.from; f <= 1.3; f += 0.01) {
      const r = ratio(f * copy)
      expect(r).toBeLessThanOrEqual(prev + 1e-9)
      expect(prev - r).toBeLessThan(0.05) // broad and soft: no edge
      prev = r
    }
    expect(1 - N.depth).toBeGreaterThan(0.3) // some still pass around and between the words
    // a function of the distance along the beam alone (the light), the same across it: no box on the screen
    for (const off of [0.05, 0.12, 0.2]) expect(ratio(0.85 * copy, off)).toBeCloseTo(ratio(0.85 * copy), 9)
    // and how near the copy the light on a flake comes from (it is drawn softer, capped lower, there)
    const near = (f: number) => flakeLight(lamp.clone().addScaledVector(ahead, f * copy), [lamp], [ahead], 1, undefined, state).near
    expect(near(0.3)).toBe(0)
    expect(near(1.1)).toBeGreaterThan(0.99)
    expect(N.cap).toBeLessThan(0.85)
  })
})
