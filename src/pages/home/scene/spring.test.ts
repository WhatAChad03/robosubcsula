import { Quaternion, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { dampQuaternion, Spring } from './spring'

const run = (s: Spring, target: number, seconds: number, fps: number) => {
  for (let i = 0; i < Math.round(seconds * fps); i++) s.step(target, 1 / fps)
  return s.value
}

describe('Spring: critically damped, frame-rate independent', () => {
  it('ends up in the same place whether it runs at 30, 60 or 144 fps', () => {
    const at = (fps: number) => run(new Spring(0, 8), 1, 0.5, fps) // a whole number of frames at each rate
    expect(at(30)).toBeCloseTo(at(60), 9)
    expect(at(144)).toBeCloseTo(at(60), 9)
  })

  it('moves smoothly toward the target and settles without overshooting', () => {
    const s = new Spring(0, 8)
    let prev = 0
    for (let i = 0; i < 240; i++) {
      s.step(1, 1 / 60)
      expect(s.value).toBeGreaterThanOrEqual(prev) // never backs up
      expect(s.value).toBeLessThanOrEqual(1 + 1e-9) // never overshoots
      prev = s.value
    }
    expect(s.value).toBeCloseTo(1, 4)
  })

  it('does not jump on a long frame (a stalled or background tab)', () => {
    const s = new Spring(0, 8)
    s.step(1, 5)
    expect(s.value).toBeLessThan(0.9) // capped to a 0.1 s step
  })

  it('carries its velocity when the target changes mid-move (no sudden stop or restart)', () => {
    const s = new Spring(0, 8)
    run(s, 1, 0.1, 60)
    const v = s.velocity
    s.step(2, 1 / 60)
    expect(s.velocity).toBeGreaterThan(v * 0.9)
  })
})

describe('dampQuaternion', () => {
  it('turns gradually toward the target, independent of frame rate', () => {
    const target = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2)
    const turn = (fps: number) => {
      const q = new Quaternion()
      for (let i = 0; i < Math.round(0.2 * fps); i++) dampQuaternion(q, target, 6, 1 / fps)
      return q
    }
    const a = turn(30)
    const b = turn(120)
    expect(a.angleTo(b)).toBeLessThan(1e-6)
    expect(a.angleTo(target)).toBeGreaterThan(0.1) // still on its way after 0.2 s
  })
})
