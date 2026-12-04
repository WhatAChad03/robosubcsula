import { describe, expect, it } from 'vitest'
import { FrameStats } from './stats'

describe('FrameStats', () => {
  it('reports fps and frame-time percentiles over the recent window', () => {
    const s = new FrameStats(2000)
    let t = 0
    for (let i = 0; i < 120; i++) s.frame((t += 1000 / 60))
    const r = s.report()
    expect(r.fps).toBeCloseTo(60, 0)
    expect(r.p50).toBeCloseTo(16.7, 1)
    expect(r.p95).toBeCloseTo(16.7, 1)
    expect(r.long).toBe(0)
  })

  it('counts long frames (over 25 ms) and shows them in p95/max', () => {
    const s = new FrameStats(5000) // the whole run fits in the window
    let t = 0
    s.frame(t)
    for (let i = 0; i < 100; i++) s.frame((t += i % 10 === 0 ? 50 : 1000 / 60))
    const r = s.report()
    expect(r.long).toBe(10)
    expect(r.max).toBeCloseTo(50, 0)
    expect(r.fps).toBeLessThan(60)
  })

  it('forgets frames older than the window', () => {
    const s = new FrameStats(1000)
    let t = 0
    for (let i = 0; i < 10; i++) s.frame((t += 200)) // slow start
    for (let i = 0; i < 120; i++) s.frame((t += 1000 / 60))
    expect(s.report().max).toBeLessThan(20)
  })
})
