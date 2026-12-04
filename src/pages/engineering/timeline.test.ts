import fs from 'fs'
import path from 'path'
import { describe, expect, it } from 'vitest'
import { BEATS, frameSrc, SEQUENCE } from './engineering'
import { openingState, TIMELINE } from './timeline'

const steps = Array.from({ length: 2001 }, (_, i) => i / 2000)
const holdFrame = (k: number) => (k + 1) * SEQUENCE.framesPerMove

describe("the Engineering page's pinned opening", () => {
  it('matches the rendered sequence, every frame of which is in the site', () => {
    const manifest = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../../public/media/engineering/sequence/manifest.json'), 'utf8'))
    expect(manifest.frames).toBe(SEQUENCE.frames)
    expect(manifest.framesPerMove).toBe(SEQUENCE.framesPerMove)
    expect(manifest.size).toEqual([...SEQUENCE.size])
    expect(manifest.holds.filter((h: { lit?: string }) => h.lit).map((h: { name: string }) => h.name)).toEqual(BEATS.map((b) => b.id))
    for (let i = 0; i < SEQUENCE.frames; i++) expect(fs.existsSync(path.resolve(__dirname, '../../../public', frameSrc(i).slice(1))), frameSrc(i)).toBe(true)
  })

  it('opens on the heading and the first view, and ends on the overview and the last view', () => {
    const start = openingState(0)
    expect(start.frame).toBe(0)
    expect(start.intro).toBe(1)
    expect(start.beats.every((b) => b.shown === 0)).toBe(true)
    expect(start.release).toBe(0)
    expect(start.active).toBe(-1)
    const end = openingState(1)
    expect(end.frame).toBe(SEQUENCE.frames - 1)
    expect(end.intro).toBe(0)
    expect(end.release).toBe(1)
    expect(end.beats.every((b) => b.shown === 0)).toBe(true)
    expect(end.active).toBe(-1)
  })

  it('holds the camera on each discipline while its words and lit parts are fully shown', () => {
    TIMELINE.beats.forEach((w, k) => {
      const mid = (w[1] + w[2]) / 2
      const s = openingState(mid)
      expect(s.frame).toBe(holdFrame(k))
      expect(s.beats[k].shown).toBe(1)
      expect(s.lit[k]).toBe(1)
      expect(s.active).toBe(k)
    })
  })

  it("keeps a discipline's words fully readable from before the camera arrives until the camera leaves for the next", () => {
    const leave = [...TIMELINE.moves.slice(1).map((m) => m[0]), TIMELINE.exit[0]]
    TIMELINE.moves.forEach((m, k) => {
      for (const p of steps.filter((x) => x >= m[1] && x <= leave[k])) expect(openingState(p).beats[k].shown, `beat ${k} at ${p}`).toBe(1)
    })
  })

  it('never leaves the vehicle moving without words for more than a sliver of the scroll', () => {
    let gap = 0
    let longest = 0
    for (const p of steps) {
      const s = openingState(p)
      const best = Math.max(s.intro, ...s.beats.map((b) => b.shown), s.release)
      gap = best < 0.5 ? gap + 1 / (steps.length - 1) : 0
      longest = Math.max(longest, gap)
    }
    expect(longest).toBeLessThan(0.03) // (about an eighth of a screen)
  })

  it('marks the discipline whose words are shown, in both directions, and hands over at one point', () => {
    for (const p of steps) {
      const s = openingState(p)
      const shown = s.beats.findIndex((b) => b.shown > 0)
      if (shown >= 0) expect(s.active, `at ${p}`).toBe(shown)
      if (s.intro > 0 || s.release > 0) expect(s.active, `at ${p}`).toBe(-1)
    }
    // one change of mark at each hand-over, never a gap with nothing marked between two disciplines
    const marks = steps.map((p) => openingState(p).active)
    const changes = marks.filter((m, i) => i > 0 && m !== marks[i - 1])
    expect(changes).toEqual([0, 1, 2, -1])
  })

  it('lights parts only while the camera is held on their view (so the highlight lines up with the model)', () => {
    for (const p of steps) {
      const s = openingState(p)
      s.lit.forEach((v, k) => {
        if (v > 0) {
          expect(s.frame, `lit ${k} at ${p}`).toBe(holdFrame(k))
          expect(s.active, `lit ${k} at ${p}`).toBe(k)
          expect(s.beats[k].shown, `lit ${k} at ${p}`).toBe(1)
        }
      })
    }
  })

  it('moves the camera only forward with the scroll (so scrolling back runs it backwards), and never jumps', () => {
    let prev = openingState(0)
    for (const p of steps.slice(1)) {
      const s = openingState(p)
      expect(s.frame).toBeGreaterThanOrEqual(prev.frame)
      expect(s.frame - prev.frame).toBeLessThan(1) // at most a frame for a two-thousandth of the opening
      prev = s
    }
  })

  it('never shows two pieces of text at once', () => {
    for (const p of steps) {
      for (const narrow of [false, true]) {
        const s = openingState(p, narrow)
        const shown = [s.intro, ...s.beats.map((b) => b.shown), s.release].filter((v) => v > 0.02)
        expect(shown.length, `at ${p}`).toBeLessThanOrEqual(1)
      }
    }
  })

  it('settles the vehicle before the overview is fully in, and holds the overview before the page scrolls on', () => {
    for (const narrow of [false, true]) {
      const settled = openingState(TIMELINE.release[1], narrow).vehicle
      expect(settled).toEqual(openingState(1, narrow).vehicle)
    }
    expect(1 - TIMELINE.release[1]).toBeGreaterThanOrEqual(0.06)
  })

  it('keeps the vehicle on the stage', () => {
    for (const p of steps) {
      for (const narrow of [false, true]) {
        const v = openingState(p, narrow).vehicle
        expect(Math.abs(v.x)).toBeLessThanOrEqual(0.2)
        expect(v.scale).toBeGreaterThan(0.55)
        expect(v.scale).toBeLessThanOrEqual(1)
      }
    }
  })
})
