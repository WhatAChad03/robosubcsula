import { describe, expect, it } from 'vitest'
import { CROSSING_RATE, crossingZone } from './dive'
import { VISUAL, VisualProgress } from './visualProgress'

const zone = crossingZone()

/** Steps a VisualProgress at `fps` toward scroll(t) for `secs`, returning every frame. */
function run(p0: number, scroll: (t: number) => number, secs: number, fps = 60) {
  const v = new VisualProgress(p0)
  const frames: { t: number; raw: number; p: number; vel: number }[] = []
  for (let f = 1; f <= Math.round(secs * fps); f++) {
    const t = f / fps
    const raw = scroll(t)
    v.step(raw, 1 / fps)
    frames.push({ t, raw, p: v.value, vel: v.velocity })
  }
  return frames
}

/** Seconds until the visual progress is within 0.001 of a target the scroll jumped to at t = 0. */
function catchUp(from: number, to: number, fps = 60) {
  const frames = run(from, () => to, 6, fps)
  const i = frames.findIndex((_, k) => frames.slice(k).every((g) => Math.abs(g.p - to) < 0.001))
  return frames[i].t
}

describe('visual progress (what every scroll-driven visual follows)', () => {
  it('starts where the page is and holds still while the scroll does', () => {
    for (const f of run(0.4, () => 0.4, 2)) expect(f.p).toBe(0.4)
  })

  it('keeps slow scrolling nearly 1:1 (well under a tenth of a second behind)', () => {
    for (const speed of [0.03, 0.1, 0.3]) {
      for (const dir of [1, -1]) {
        const p0 = dir > 0 ? 0.3 : 0.7
        const frames = run(p0, (t) => p0 + dir * speed * Math.min(t, 1.2), 1.2)
        // from the first frame on (starting included), never more than 70 ms of scrolling behind
        for (const f of frames) expect(Math.abs(f.raw - f.p) / speed, `${speed}/s ${dir > 0 ? 'down' : 'up'} at ${f.t.toFixed(2)} s`).toBeLessThan(0.07)
      }
    }
  })

  it('catches up with a one-stage jump in 0.6–0.9 s, both ways', () => {
    for (const [a, b] of [[0.25, 0.5], [0.5, 0.75], [0.75, 1], [0.5, 0.25], [0.75, 0.5], [1, 0.75]]) {
      const t = catchUp(a, b)
      expect(t, `${a} → ${b}`).toBeGreaterThanOrEqual(0.6)
      expect(t, `${a} → ${b}`).toBeLessThanOrEqual(0.9)
    }
  })

  it('catches up with a three-stage jump within ~1.4 s, and a full-page one with the surface crossing on top', () => {
    expect(catchUp(0.25, 1)).toBeLessThanOrEqual(1.4)
    expect(catchUp(1, 0.25)).toBeLessThanOrEqual(1.4)
    const crossing = (zone.end - zone.start) / CROSSING_RATE
    for (const [a, b] of [[0, 1], [1, 0]]) expect(catchUp(a, b), `${a} → ${b}`).toBeLessThanOrEqual(1.4 + crossing + 0.25)
  })

  it('passes through every value on the way (never skips ahead), at no more than its top speed', () => {
    for (const [a, b] of [[0, 1], [1, 0], [0.5, 0.75], [0.3, 0.31]]) {
      const frames = run(a, () => b, 4)
      let prev = a
      for (const f of frames) {
        expect(Math.abs(f.p - prev)).toBeLessThanOrEqual(VISUAL.maxSpeed / 60 + 1e-12)
        expect((f.p - prev) * Math.sign(b - a)).toBeGreaterThanOrEqual(-1e-12) // one way only: no overshoot and back
        expect((b - f.p) * Math.sign(b - a)).toBeGreaterThanOrEqual(-1e-12) // never past the target
        prev = f.p
      }
    }
  })

  it('never goes past anywhere the scroll has been, however it moves (flicks, reversals, scrubbing)', () => {
    let seed = 7
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
    for (let trial = 0; trial < 20; trial++) {
      const stops = Array.from({ length: 12 }, () => ({ at: rnd() * 6, to: rnd() }))
      const scroll = (t: number) => stops.filter((s) => s.at <= t).reduce((_, s) => s.to, 0.5)
      let lo = 0.5
      let hi = 0.5
      for (const f of run(0.5, scroll, 8)) {
        lo = Math.min(lo, f.raw)
        hi = Math.max(hi, f.raw)
        expect(f.p).toBeGreaterThanOrEqual(lo - 1e-9)
        expect(f.p).toBeLessThanOrEqual(hi + 1e-9)
      }
    }
  })

  it('reverses smoothly from where it is: no jump in place or speed when the scroll turns back mid-way', () => {
    // a flick to Stage 5, turned back to Stage 2 a third of a second later
    const frames = run(0.5, (t) => (t < 0.33 ? 1 : 0.25), 3)
    for (let i = 1; i < frames.length; i++) {
      expect(Math.abs(frames[i].vel - frames[i - 1].vel)).toBeLessThanOrEqual(VISUAL.brake / 60 + 1e-9)
      expect(Math.abs(frames[i].p - frames[i - 1].p)).toBeLessThanOrEqual(VISUAL.maxSpeed / 60 + 1e-12)
    }
    const turnedAt = frames.findIndex((f) => f.t >= 0.33)
    const furthest = Math.max(...frames.map((f) => f.p))
    expect(furthest - frames[turnedAt - 1].p).toBeLessThan(0.05) // carries on only briefly before coming back
  })

  it('moves the same at any frame rate', () => {
    for (const [a, b] of [[0.5, 0.75], [1, 0], [0.2, 0.9]]) {
      const ref = run(a, () => b, 3, 240)
      for (const fps of [30, 60, 120, 144]) {
        const frames = run(a, () => b, 3, fps)
        for (const f of frames) {
          const r = ref[Math.round(f.t * 240) - 1]
          expect(Math.abs(f.p - r.p), `${fps} fps at ${f.t.toFixed(3)} s`).toBeLessThan(0.003)
        }
        expect(Math.abs(catchUp(a, b, fps) - catchUp(a, b, 240))).toBeLessThanOrEqual(1 / fps + 1 / 240 + 1e-9) // to the frame
      }
    }
  })

  it('crosses the surface no faster than the approved crossing rate, however fast the scroll', () => {
    for (const [a, b] of [[0, 1], [1, 0], [0, 0.25], [0.25, 0]]) {
      const frames = run(a, () => b, 5)
      let inZone = 0
      let prev = a
      for (const f of frames) {
        const lo = Math.min(prev, f.p)
        const hi = Math.max(prev, f.p)
        if (hi > zone.start && lo < zone.end) {
          // the stretch inside the zone this frame moved at no more than CROSSING_RATE
          expect(Math.min(hi, zone.end) - Math.max(lo, zone.start)).toBeLessThanOrEqual((CROSSING_RATE / 60) * 1.02)
          inZone++
        }
        prev = f.p
      }
      expect(inZone, `${a} → ${b}`).toBeGreaterThanOrEqual(Math.floor(((zone.end - zone.start) / CROSSING_RATE) * 60) - 1)
    }
  })

  it('does not hold or slow a scroll that crosses the surface more slowly than that', () => {
    const speed = CROSSING_RATE * 0.9
    const frames = run(zone.start - 0.005, (t) => zone.start - 0.005 + speed * t, 1)
    const last = frames[frames.length - 1]
    expect(Math.abs(last.raw - last.p) / speed).toBeLessThan(0.07)
  })

  it('takes no huge step after a stalled frame', () => {
    const v = new VisualProgress(0.3)
    v.step(1, 5)
    expect(v.value - 0.3).toBeLessThan(0.1)
  })
})
