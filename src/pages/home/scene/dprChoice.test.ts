import { describe, expect, it } from 'vitest'
import { COST_ROUNDS, dprCandidates, FRAME_BUDGET_MS, pickDpr, steadyCost } from './dprChoice'

describe('pixel ratio chosen once at load', () => {
  it('offers 1.5 → 1 on a Retina screen, within the pixel budget for the viewport', () => {
    expect(dprCandidates(2, 1440, 900)).toEqual([1.5, 1.25, 1])
    expect(dprCandidates(2, 1920, 1080)).toEqual([1.25, 1]) // 1.5 would be 4.7 M pixels
    expect(dprCandidates(1, 1920, 1080)).toEqual([1]) // never above the screen's own ratio
    expect(dprCandidates(2, 3840, 2160)).toEqual([1])
  })

  it('takes the sharpest ratio whose frame fits the budget, else the cheapest', () => {
    const cost = { 1.5: 12, 1.25: 8.5, 1: 6 } as Record<number, number>
    expect(pickDpr([1.5, 1.25, 1], (d) => cost[d])).toBe(1.25)
    expect(pickDpr([1.5, 1.25, 1], () => FRAME_BUDGET_MS)).toBe(1.5)
    expect(pickDpr([1.5, 1.25, 1], () => 40)).toBe(1)
  })

  it('stops measuring once a ratio fits (the load stays short)', () => {
    const tried: number[] = []
    pickDpr([1.5, 1.25, 1], (d) => { tried.push(d); return d > 1.3 ? 20 : 5 })
    expect(tried).toEqual([1.5, 1.25])
  })

  it('counts a ratio as fitting only if it fits in every round (one lucky, low reading never picks it)', () => {
    const readings = [8, 13, 12.5] // the same frame measured in separate rounds: one low outlier, then its real cost
    let i = 0
    expect(steadyCost(() => readings[i++])).toBe(13)
    expect(i).toBe(COST_ROUNDS)
    expect(COST_ROUNDS).toBeGreaterThanOrEqual(2)
  })
})
