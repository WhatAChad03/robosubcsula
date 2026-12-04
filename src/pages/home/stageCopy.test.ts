import { describe, expect, it } from 'vitest'
import { CHAPTERS } from '../../content/copy'
import { stageBlend } from './scene/poses'
import { lampLevels } from './scene/dive'
import {
  BEAMS_AT_COPY, DEEP_WATER_COPY, DEEP_WATER_TIMING, DEEP_WATER_WORDS, deepWaterReveal, INTEGRATION_COPY, INTEGRATION_TIMING, INTEGRATION_WORDS,
  integrationReveal, stageCopyFade, TEAM_COPY, TEAM_TIMING, TEAM_WORDS, teamReveal, VEHICLE_COPY, VEHICLE_WINDOW,
} from './stageCopy'

describe('Stage 2 (Vehicle) copy for /realtime-water-test', () => {
  it("is the homepage's approved Vehicle section, word for word", () => {
    expect(VEHICLE_COPY).toBe(CHAPTERS.find((c) => c.id === 'vehicle'))
    expect(VEHICLE_COPY.index).toBe('01')
    expect(VEHICLE_COPY.kicker).toBe('The vehicle')
    expect(VEHICLE_COPY.title).toEqual(['Designed.', 'Built.', 'Tested.'])
  })

  it('reveals as the sub finishes settling into Stage 2 and is fully shown over its resting pose', () => {
    // the dive into Stage 2 has finished moving at 82% of its segment (visual progress 0.205)
    expect(VEHICLE_WINDOW.inEnd).toBeCloseTo(0.25 * 0.82, 9)
    expect(VEHICLE_WINDOW.inStart).toBeGreaterThan(0.25 * 0.7)
    for (let p = VEHICLE_WINDOW.inEnd; p <= VEHICLE_WINDOW.outStart; p += 0.001) expect(stageCopyFade(p, VEHICLE_WINDOW)).toEqual({ opacity: 1, shift: 0 })
    expect(stageCopyFade(0.25, VEHICLE_WINDOW).opacity).toBe(1) // Stage 2 itself
  })

  it('is gone before Stage 2 → 3 starts to move', () => {
    let firstMove = 0.25
    while (stageBlend(firstMove).from === 1 && stageBlend(firstMove).t === 0) firstMove += 0.0001
    expect(VEHICLE_WINDOW.outEnd).toBeLessThan(firstMove)
    for (const p of [VEHICLE_WINDOW.outEnd, firstMove, 0.5, 1]) expect(stageCopyFade(p, VEHICLE_WINDOW).opacity).toBe(0)
  })

  it('is hidden everywhere outside its range (Hero, the dive, later stages)', () => {
    for (const p of [0, 0.05, 0.1, VEHICLE_WINDOW.inStart, 0.3, 0.75, 1]) expect(stageCopyFade(p, VEHICLE_WINDOW).opacity).toBe(0)
  })

  it('rises in and rises out smoothly, with no jumps, and lands exactly on shown and hidden', () => {
    let prev = stageCopyFade(VEHICLE_WINDOW.inStart, VEHICLE_WINDOW)
    expect(prev.shift).toBeGreaterThan(0) // starts a little below its place
    for (let p = VEHICLE_WINDOW.inStart; p <= VEHICLE_WINDOW.outEnd + 1e-9; p += 0.0002) {
      const f = stageCopyFade(p, VEHICLE_WINDOW)
      expect(Math.abs(f.opacity - prev.opacity)).toBeLessThan(0.03)
      expect(f.shift).toBeLessThanOrEqual(prev.shift + 1e-9) // only ever moving up
      prev = f
    }
    expect(stageCopyFade(VEHICLE_WINDOW.outEnd - 1e-7, VEHICLE_WINDOW).opacity).toBe(0)
    expect(stageCopyFade(VEHICLE_WINDOW.inEnd - 1e-7, VEHICLE_WINDOW).opacity).toBe(1)
  })
})

describe('Stage 3 (Integration) copy for /realtime-water-test', () => {
  const at = (vp: number) => integrationReveal(vp)
  const pieces = (vp: number) => {
    const r = at(vp)
    return [r.label, ...r.words, r.body, r.cta]
  }
  /** The first visual progress (stepping by 0.0001) at which `pick` is above `level`. */
  const first = (pick: (vp: number) => number, level: number, from = 0.4) => {
    for (let p = from; p <= 0.6; p += 0.0001) if (pick(p) > level) return p
    return Infinity
  }

  it("is the content's Integration chapter, word for word, its headline revealed word by word in its own lines", () => {
    expect(INTEGRATION_COPY).toBe(CHAPTERS.find((c) => c.id === 'engineering'))
    expect(INTEGRATION_COPY.index).toBe('02')
    expect(INTEGRATION_COPY.kicker).toBe('Integration')
    expect(INTEGRATION_COPY.title).toEqual(['Control', 'in every', 'direction.'])
    expect(INTEGRATION_COPY.body).toBe('Mechanical, electrical and software systems work together through every stage of the dive.')
    expect(INTEGRATION_COPY.cta).toEqual({ label: 'How we build', href: '/engineering' })
    expect(INTEGRATION_COPY.side).toBe('left')
    expect(INTEGRATION_WORDS).toEqual([['Control'], ['in', 'every'], ['direction.']])
    expect(at(0.5).words).toHaveLength(4)
  })

  it('is completely hidden through vp 0.435, over Stage 2 and from vp 0.565 on (Stage 4, Stage 5)', () => {
    for (const p of [0, 0.1, 0.205, 0.25, 0.295, 0.375, 0.42, 0.435, 0.565, 0.6, 0.69, 0.75, 1]) {
      expect(at(p).visible, String(p)).toBe(false)
      for (const x of pieces(p)) expect(x.opacity).toBe(0)
    }
  })

  it('never shares the screen with the Stage 2 copy', () => {
    for (let p = 0; p <= 1; p += 0.0005) {
      if (at(p).visible) expect(stageCopyFade(p, VEHICLE_WINDOW).opacity).toBe(0)
    }
  })

  it('is fully shown, still and sharp over the settled Stage 3 pose (vp 0.50–0.535)', () => {
    for (let p = 0.5; p <= 0.535 + 1e-9; p += 0.0005) {
      for (const x of pieces(p)) expect(x).toEqual({ opacity: 1, shift: 0, blur: 0 })
    }
  })

  it('reveals in order: the label first, the headline word by word in reading order, then the body, the CTA last', () => {
    const r = (k: number) => (p: number) => pieces(p)[k].opacity
    const starts = pieces(0.5).map((_, k) => first(r(k), 0))
    const fulls = pieces(0.5).map((_, k) => first(r(k), 0.999))
    for (let k = 1; k < starts.length; k++) {
      expect(starts[k]).toBeGreaterThan(starts[k - 1])
      expect(fulls[k]).toBeGreaterThan(fulls[k - 1])
    }
    expect(starts[0]).toBeGreaterThanOrEqual(0.435)
    expect(fulls.at(-1)).toBeLessThanOrEqual(0.5)
  })

  it('only begins once the sub has all but settled into Stage 3 (never while it is large and end-on in the move)', () => {
    const start = first((p) => Math.max(...pieces(p).map((x) => x.opacity)), 0)
    const b = stageBlend(start)
    expect(b.from).toBe(1)
    expect(b.t).toBeGreaterThan(0.95)
  })

  it('fades out as one block, moving up, as Stage 3 → 4 begins (starting no more than 0.01 before it moves)', () => {
    let moves = 0.5
    while (stageBlend(moves).from === 2 && stageBlend(moves).t === 0) moves += 0.0001
    const leave = first((p) => 1 - Math.min(...pieces(p).map((x) => x.opacity)), 0, 0.5)
    expect(leave).toBeGreaterThan(moves - 0.0101)
    for (let p = leave; p < 0.565; p += 0.001) {
      const xs = pieces(p)
      for (const x of xs) {
        expect(x.opacity).toBe(xs[0].opacity) // together
        expect(x.shift).toBeLessThanOrEqual(0) // upward
        expect(x.blur).toBe(0)
      }
    }
  })

  it('headline words resolve from slightly below and blurred to sharp in place; nothing jumps', () => {
    const w = (p: number) => at(p).words[0]
    const s = first((p) => w(p).opacity, 0)
    expect(w(s).shift).toBeGreaterThan(0)
    expect(w(s).blur).toBeGreaterThan(2)
    let prev = pieces(0.43)
    for (let p = 0.43; p <= 0.57; p += 0.0002) {
      const cur = pieces(p)
      cur.forEach((x, k) => {
        expect(Math.abs(x.opacity - prev[k].opacity)).toBeLessThan(0.06)
        expect(Math.abs(x.shift - prev[k].shift)).toBeLessThan(1.5)
        expect(Math.abs(x.blur - prev[k].blur)).toBeLessThan(0.8)
      })
      prev = cur
    }
  })

  it('is a function of the visual progress alone: slow, fast, forward and reverse give the same state at the same vp', () => {
    const forward = [0.44, 0.452, 0.46, 0.47, 0.49, 0.55].map((p) => JSON.stringify(at(p)))
    const backward = [0.55, 0.49, 0.47, 0.46, 0.452, 0.44].map((p) => JSON.stringify(at(p))).reverse()
    expect(forward).toEqual(backward)
    expect(JSON.stringify(at(0.5))).toBe(JSON.stringify(at(0.5)))
  })

  it("leaves Stage 2's window exactly as approved", () => {
    expect(VEHICLE_WINDOW).toEqual({ inStart: 0.185, inEnd: 0.205, outStart: 0.27, outEnd: 0.29 })
  })
})

describe('Stage 4 (Deep water) copy for /realtime-water-test', () => {
  const at = (vp: number) => deepWaterReveal(vp)
  const pieces = (vp: number) => {
    const r = at(vp)
    return [r.label, ...r.words, r.body, r.cta]
  }
  const first = (pick: (vp: number) => number, level: number, from = 0.65) => {
    for (let p = from; p <= 0.9; p += 0.0001) if (pick(p) > level) return p
    return Infinity
  }
  const anyShown = (vp: number) => Math.max(...pieces(vp).map((x) => x.opacity))

  it("is the content's Deep water chapter, word for word, its headline in the content's own lines", () => {
    expect(DEEP_WATER_COPY).toBe(CHAPTERS.find((c) => c.id === 'competition'))
    expect(DEEP_WATER_COPY.index).toBe('03')
    expect(DEEP_WATER_COPY.kicker).toBe('Deep water')
    expect(DEEP_WATER_COPY.title).toEqual(['When visibility', 'ends, autonomy', 'begins.'])
    expect(DEEP_WATER_COPY.body).toBe('The front camera and lights reveal the path ahead as the vehicle moves through deep water.')
    expect(DEEP_WATER_COPY.cta).toEqual({ label: 'See the mission', href: '/competition' })
    expect(DEEP_WATER_COPY.side).toBe('right')
    expect(DEEP_WATER_WORDS).toEqual([['When', 'visibility'], ['ends,', 'autonomy'], ['begins.']])
    expect(at(0.75).words).toHaveLength(5)
  })

  it('is completely hidden through Stage 3 and its move, and from before the Stage 5 rest on', () => {
    for (const p of [0, 0.25, 0.5, 0.545, 0.565, 0.6, 0.65, 0.685, 0.7, 0.705, 0.7089, 0.815, 0.85, 0.9, 0.955, 1]) {
      expect(at(p).visible, String(p)).toBe(false)
      for (const x of pieces(p)) expect(x.opacity).toBe(0)
    }
  })

  it('begins only after the Stage 3 copy is completely gone, and never shares the screen with it or Stage 2', () => {
    const start = first(anyShown, 0)
    const s3gone = first((p) => 1 - Math.max(integrationReveal(p).label.opacity, ...integrationReveal(p).words.map((w) => w.opacity)), 0.999, 0.5)
    expect(start).toBeGreaterThan(s3gone)
    for (let p = 0; p <= 1; p += 0.0005) {
      if (!at(p).visible) continue
      expect(integrationReveal(p).visible).toBe(false)
      expect(stageCopyFade(p, VEHICLE_WINDOW).opacity).toBe(0)
    }
  })

  it('is caused by the headlights: the label starts as the beams, strengthening, reach the copy; all shown by the rest', () => {
    const start = first(anyShown, 0)
    expect(start).toBeCloseTo(BEAMS_AT_COPY, 3)
    // by then the sub has stopped moving into Stage 4 (0.705), the lenses are fully lit, the beams are well up, and
    // their front (1.5 × the way to the copy at full reach) has come to the copy's left edge (about 0.6 of the way)
    expect(stageBlend(start)).toMatchObject({ from: 2, t: 1 })
    const l = lampLevels(start)
    expect(l.lens).toBe(1)
    expect(l.beams).toBeGreaterThan(0.8)
    expect(l.reach * 1.5).toBeGreaterThanOrEqual(0.6)
    for (let p = 0.65; p < start; p += 0.0005) expect(anyShown(p)).toBe(0)
    // the first thing in is the label
    expect(first((p) => at(p).label.opacity, 0)).toBeCloseTo(start, 3)
    // and the whole copy is in, still and sharp, before the Stage 4 rest (0.75)
    const done = first((p) => Math.min(...pieces(p).map((x) => x.opacity)), 0.999)
    expect(done).toBeLessThan(0.75)
    for (const x of pieces(0.745)) expect(x).toEqual({ opacity: 1, shift: 0, blur: 0 })
  })

  it('reveals in order: the label, the headline word by word in reading order, then the body, the CTA last', () => {
    const r = (k: number) => (p: number) => pieces(p)[k].opacity
    const starts = pieces(0.75).map((_, k) => first(r(k), 0))
    const fulls = pieces(0.75).map((_, k) => first(r(k), 0.999))
    for (let k = 1; k < starts.length; k++) {
      expect(starts[k]).toBeGreaterThan(starts[k - 1])
      expect(fulls[k]).toBeGreaterThan(fulls[k - 1])
    }
  })

  it('is fully shown, still and sharp at the Stage 4 rest (vp 0.75) and held through the settled composition', () => {
    for (let p = 0.75; p <= DEEP_WATER_TIMING.out![0] + 1e-9; p += 0.0005) {
      for (const x of pieces(p)) expect(x).toEqual({ opacity: 1, shift: 0, blur: 0 })
    }
  })

  it('fades out as one block, moving up, as Stage 4 → 5 begins, and is gone long before the Stage 5 rest', () => {
    let moves = 0.75
    while (stageBlend(moves).from === 3 && stageBlend(moves).t === 0) moves += 0.0001
    const leave = first((p) => 1 - Math.min(...pieces(p).map((x) => x.opacity)), 0, 0.75)
    expect(leave).toBeGreaterThan(moves - 0.0101)
    const gone = first((p) => 1 - anyShown(p), 0.999, 0.75)
    expect(gone).toBeLessThan(0.955) // the Stage 5 rest
    for (let p = leave; p < gone; p += 0.0005) {
      const xs = pieces(p)
      for (const x of xs) {
        expect(x.opacity).toBe(xs[0].opacity)
        expect(x.shift).toBeLessThanOrEqual(0)
        expect(x.blur).toBe(0)
      }
    }
  })

  it('headline words resolve from slightly below and blurred to sharp in place; nothing jumps', () => {
    const w = (p: number) => at(p).words[0]
    const s = first((p) => w(p).opacity, 0)
    expect(w(s).shift).toBeGreaterThan(0)
    expect(w(s).blur).toBeGreaterThan(2)
    let prev = pieces(0.7)
    for (let p = 0.7; p <= 0.83; p += 0.0002) {
      const cur = pieces(p)
      cur.forEach((x, k) => {
        expect(Math.abs(x.opacity - prev[k].opacity)).toBeLessThan(0.06)
        expect(Math.abs(x.shift - prev[k].shift)).toBeLessThan(1.5)
        expect(Math.abs(x.blur - prev[k].blur)).toBeLessThan(0.8)
      })
      prev = cur
    }
  })

  it('is a function of the visual progress alone: slow, fast, forward and reverse give the same state at the same vp', () => {
    const vps = [0.73, 0.735, 0.74, 0.745, 0.75, 0.8, 0.805, 0.81]
    const forward = vps.map((p) => JSON.stringify(at(p)))
    const backward = [...vps].reverse().map((p) => JSON.stringify(at(p))).reverse()
    expect(forward).toEqual(backward)
  })

  it('leaves the Stage 2 and Stage 3 copy exactly as approved', () => {
    expect(VEHICLE_WINDOW).toEqual({ inStart: 0.185, inEnd: 0.205, outStart: 0.27, outEnd: 0.29 })
    expect(INTEGRATION_TIMING).toEqual({ label: [0.44, 0.452], headline: [0.448, 0.478], word: 0.012, body: [0.47, 0.49], cta: [0.488, 0.5], out: [0.535, 0.565] })
    expect(INTEGRATION_WORDS).toEqual([['Control'], ['in', 'every'], ['direction.']])
  })
})

describe('Stage 5 (Team) copy and statistics for /realtime-water-test', () => {
  const at = (vp: number) => teamReveal(vp)
  const pieces = (vp: number) => {
    const r = at(vp)
    return [r.label, ...r.words, r.body, ...r.stats, r.cta]
  }
  const first = (pick: (vp: number) => number, level: number, from = 0.8) => {
    for (let p = from; p <= 1 + 1e-9; p += 0.0001) if (pick(p) > level) return p
    return Infinity
  }
  const anyShown = (vp: number) => Math.max(...pieces(vp).map((x) => x.opacity))

  it("is the content's Team chapter and statistics, word for word, its headline in the content's own lines", () => {
    expect(TEAM_COPY).toBe(CHAPTERS.find((c) => c.id === 'team'))
    expect(TEAM_COPY.index).toBe('04')
    expect(TEAM_COPY.kicker).toBe('The team')
    expect(TEAM_COPY.title).toEqual(['Built by', 'students.', 'Driven by purpose.'])
    expect(TEAM_COPY.body).toBe('Wailord is the result of students designing, fabricating, programming and testing one system together.')
    expect(TEAM_COPY.cta).toEqual({ label: 'Meet the team', href: '/team' })
    expect(TEAM_COPY.side).toBe('left')
    expect(TEAM_COPY.stats).toEqual([
      { value: '08', label: 'Thrusters' },
      { value: '03', label: 'Core systems' },
      { value: '01', label: 'Autonomous vehicle' },
    ])
    expect(TEAM_WORDS).toEqual([['Built', 'by'], ['students.'], ['Driven', 'by', 'purpose.']])
    expect(at(1).words).toHaveLength(6)
    expect(at(1).stats).toHaveLength(3)
  })

  it('is completely hidden through Stages 1–4 and the turn into Stage 5, and never on screen with the Stage 4 copy', () => {
    for (const p of [0, 0.25, 0.5, 0.75, 0.8, 0.815, 0.85, 0.9, 0.93]) {
      expect(at(p).visible, String(p)).toBe(false)
      for (const x of pieces(p)) expect(x.opacity).toBe(0)
    }
    const start = first(anyShown, 0)
    const s4gone = first((p) => 1 - Math.max(...[deepWaterReveal(p).label, ...deepWaterReveal(p).words, deepWaterReveal(p).body, deepWaterReveal(p).cta].map((x) => x.opacity)), 0.999, 0.76)
    expect(start).toBeGreaterThan(s4gone)
    for (let p = 0; p <= 1; p += 0.0005) if (at(p).visible) expect(deepWaterReveal(p).visible).toBe(false)
  })

  it('only begins once the overhead composition has all but settled', () => {
    const start = first(anyShown, 0)
    const b = stageBlend(Math.min(start, 0.9999))
    expect(b.from).toBe(3)
    expect(b.t).toBeGreaterThan(0.95)
  })

  it('reveals in order: the label, the headline word by word, the body, then each statistic, the CTA last', () => {
    const r = (k: number) => (p: number) => pieces(p)[k].opacity
    const starts = pieces(1).map((_, k) => first(r(k), 0))
    const fulls = pieces(1).map((_, k) => first(r(k), 0.999))
    for (let k = 1; k < starts.length; k++) {
      expect(starts[k]).toBeGreaterThan(starts[k - 1])
      expect(fulls[k]).toBeGreaterThan(fulls[k - 1])
    }
  })

  it('is fully shown, still and sharp before the end of the page, and stays so right to the end (it never leaves)', () => {
    const full = first((p) => Math.min(...pieces(p).map((x) => x.opacity)), 0.999)
    expect(full).toBeLessThanOrEqual(0.99) // the last few px of scroll already show it complete
    for (let p = TEAM_TIMING.cta[1]; p <= 1 + 1e-9; p += 0.0005) {
      for (const x of pieces(p)) expect(x).toEqual({ opacity: 1, shift: 0, blur: 0 })
    }
    expect(TEAM_TIMING.out).toBeNull()
  })

  it('headline words resolve from slightly below and blurred to sharp in place; nothing jumps', () => {
    const w = (p: number) => at(p).words[0]
    const s = first((p) => w(p).opacity, 0)
    expect(w(s).shift).toBeGreaterThan(0)
    expect(w(s).blur).toBeGreaterThan(2)
    let prev = pieces(0.9)
    for (let p = 0.9; p <= 1; p += 0.0002) {
      const cur = pieces(p)
      cur.forEach((x, k) => {
        expect(Math.abs(x.opacity - prev[k].opacity)).toBeLessThan(0.06)
        expect(Math.abs(x.shift - prev[k].shift)).toBeLessThan(1.5)
        expect(Math.abs(x.blur - prev[k].blur)).toBeLessThan(0.8)
      })
      prev = cur
    }
  })

  it('is a function of the visual progress alone: slow, fast, forward and reverse give the same state at the same vp', () => {
    const vps = [0.94, 0.95, 0.96, 0.97, 0.98, 0.99, 1]
    const forward = vps.map((p) => JSON.stringify(at(p)))
    const backward = [...vps].reverse().map((p) => JSON.stringify(at(p))).reverse()
    expect(forward).toEqual(backward)
  })

  it('leaves the Stage 2, 3 and 4 copy exactly as approved', () => {
    expect(VEHICLE_WINDOW).toEqual({ inStart: 0.185, inEnd: 0.205, outStart: 0.27, outEnd: 0.29 })
    expect(INTEGRATION_TIMING).toEqual({ label: [0.44, 0.452], headline: [0.448, 0.478], word: 0.012, body: [0.47, 0.49], cta: [0.488, 0.5], out: [0.535, 0.565] })
    expect(DEEP_WATER_TIMING).toEqual({ label: [0.709, 0.716], headline: [0.712, 0.731], word: 0.007, body: [0.726, 0.737], cta: [0.734, 0.744], out: [0.795, 0.815] })
    expect(integrationReveal(0.5).stats).toEqual([])
    expect(deepWaterReveal(0.75).stats).toEqual([])
  })
})
