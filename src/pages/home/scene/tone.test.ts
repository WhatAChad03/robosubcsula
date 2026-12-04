import { Color } from 'three'
import { describe, expect, it } from 'vitest'
import { aces, hdrFor } from './tone'

describe('palette through the tone mapper', () => {
  it('brings on-screen colours back into HDR so they tone-map to themselves', () => {
    for (const hex of ['#8cc0ea', '#eef3f1', '#1d5d9c', '#0a2a55', '#02060e', '#6fb6d8']) {
      const back = aces(hdrFor(hex))
      const want = new Color(hex)
      expect(back.r).toBeCloseTo(want.r, 2)
      expect(back.g).toBeCloseTo(want.g, 2)
      expect(back.b).toBeCloseTo(want.b, 2)
    }
  })
})
