import { CHAPTERS } from '../../content/copy'

/** Stage 2's copy: the homepage's approved Vehicle section, unchanged. */
export const VEHICLE_COPY = CHAPTERS.find((c) => c.id === 'vehicle')!

/**
 * When a stage's copy shows, in visual progress: it rises in over [inStart, inEnd], holds, and rises out over
 * [outStart, outEnd].
 */
export interface CopyWindow {
  inStart: number
  inEnd: number
  outStart: number
  outEnd: number
}

/**
 * Stage 2 (visual progress 0.25). The dive into it stops moving at 82% of its segment (0.205) and Stage 2 → 3 starts
 * moving at 18% of the next (0.295): the copy rises in as the sub settles, holds over the resting pose, and is gone
 * before the sub moves on.
 */
export const VEHICLE_WINDOW: CopyWindow = { inStart: 0.185, inEnd: 0.205, outStart: 0.27, outEnd: 0.29 }

/** How far (px) the copy travels as it comes in (from below) and as it goes (upward). */
const COPY_RISE = 24

function smooth(e0: number, e1: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)))
  return t * t * (3 - 2 * t)
}

/**
 * A stage's copy at a visual progress: opacity, and vertical shift (px; positive = below its place, negative = above).
 * Rounded (opacity to 0.001, the shift to 0.1 px) so it lands exactly on fully shown and fully hidden.
 */
export function stageCopyFade(visual: number, w: CopyWindow) {
  const shown = Math.round(smooth(w.inStart, w.inEnd, visual) * 1000) / 1000
  const gone = Math.round(smooth(w.outStart, w.outEnd, visual) * 1000) / 1000
  const opacity = Math.round(Math.min(shown, 1 - gone) * 1000) / 1000
  const shift = Math.round((COPY_RISE * (1 - shown) - COPY_RISE * gone) * 10) / 10
  return { opacity, shift: shift === 0 ? 0 : shift }
}

/** Stage 3's copy: the content's Integration chapter, unchanged. */
export const INTEGRATION_COPY = CHAPTERS.find((c) => c.id === 'engineering')!

/** Its headline, word by word, in the content's own lines (so the line breaks are the content's). */
export const INTEGRATION_WORDS: readonly (readonly string[])[] = INTEGRATION_COPY.title.map((line) => line.split(' '))

/**
 * When each part of Stage 3's copy shows, in visual progress. Stage 2 → 3 stops moving at 82% of its segment (0.455)
 * and Stage 3 → 4 starts at 18% of the next (0.545). The label begins as the sub all but settles (0.44, 97% of the
 * way), the headline words follow in reading order, then the body and the CTA, all shown by 0.50; it holds over the
 * resting pose and leaves as one block as Stage 3 → 4 begins.
 */
export const INTEGRATION_TIMING: StagedTiming = {
  label: [0.44, 0.452],
  /** the first word starts at the first value, the last finishes at the second; each takes `word` */
  headline: [0.448, 0.478],
  word: 0.012,
  body: [0.47, 0.49],
  cta: [0.488, 0.5],
  out: [0.535, 0.565],
} as const

/** When each part of a stage's copy shows (see INTEGRATION_TIMING). */
export interface StagedTiming {
  label: readonly [number, number]
  headline: readonly [number, number]
  word: number
  body: readonly [number, number]
  /** its statistics, if it has any: the first starts at the first value, the last finishes at the second */
  stats?: readonly [number, number]
  /** how long each statistic takes */
  stat?: number
  cta: readonly [number, number]
  /** when it all leaves; null: it never does (the last stage, held to the end of the page) */
  out: readonly [number, number] | null
}

/** How far (px) each part rises as it comes in, and how blurred (px) a headline word starts. */
const REVEAL = { label: 10, word: 14, body: 12, stat: 12, cta: 10, blur: 6 }

/** One part of the copy at a visual progress: opacity, vertical shift (px; + below its place) and blur (px). */
export interface Reveal {
  opacity: number
  shift: number
  blur: number
}

function piece(vp: number, [a, b]: readonly [number, number], out: readonly [number, number] | null, rise: number, blur: number): Reveal {
  const shown = Math.round(smooth(a, b, vp) * 1000) / 1000
  const gone = out ? Math.round(smooth(out[0], out[1], vp) * 1000) / 1000 : 0
  const opacity = Math.round(Math.min(shown, 1 - gone) * 1000) / 1000
  const shift = Math.round((rise * (1 - shown) - COPY_RISE * gone) * 10) / 10
  const b2 = Math.round(blur * (1 - shown) * 100) / 100
  return { opacity, shift: shift === 0 ? 0 : shift, blur: b2 }
}

/**
 * Stage 3's copy at a visual progress, part by part: the label, each headline word in reading order, the body and the
 * CTA. Each comes in a little from below (the headline words also from a slight blur to sharp); all leave together,
 * moving up as Stage 2's does. A function of the visual progress alone, so a slow, fast or reversed scroll passes
 * through exactly the same states, and a jump lands straight on the right one.
 */
export function integrationReveal(vp: number) {
  return stagedReveal(vp, INTEGRATION_TIMING, INTEGRATION_WORDS)
}

/** A stage's copy at a visual progress, part by part, on its timing (see integrationReveal). */
function stagedReveal(vp: number, T: StagedTiming, lines: readonly (readonly string[])[], statCount = 0) {
  const stagger = ([a, b]: readonly [number, number], each: number, n: number) => {
    const step = n > 1 ? (b - each - a) / (n - 1) : 0
    return Array.from({ length: n }, (_, i) => [a + i * step, a + i * step + each] as const)
  }
  const n = lines.reduce((k, line) => k + line.length, 0)
  const words = stagger(T.headline, T.word, n).map((w) => piece(vp, w, T.out, REVEAL.word, REVEAL.blur))
  const label = piece(vp, T.label, T.out, REVEAL.label, 0)
  const body = piece(vp, T.body, T.out, REVEAL.body, 0)
  const stats = T.stats && T.stat ? stagger(T.stats, T.stat, statCount).map((w) => piece(vp, w, T.out, REVEAL.stat, 0)) : []
  const cta = piece(vp, T.cta, T.out, REVEAL.cta, 0)
  const visible = [label, ...words, body, ...stats, cta].some((x) => x.opacity > 0)
  return { label, words, body, stats, cta, visible }
}

/** Stage 4's copy: the content's Deep water chapter, unchanged. */
export const DEEP_WATER_COPY = CHAPTERS.find((c) => c.id === 'competition')!

/** Its headline, word by word, in the content's own lines. */
export const DEEP_WATER_WORDS: readonly (readonly string[])[] = DEEP_WATER_COPY.title.map((line) => line.split(' '))

/**
 * When the beams' light reaches the Stage 4 copy, in visual progress: their front (BEAM_REACH) has come as far as the
 * copy's left edge and is lighting it (see the scene: the copy is about 0.6–1.3 of the way the front travels).
 */
export const BEAMS_AT_COPY = 0.709

/**
 * When each part of Stage 4's copy shows, in visual progress, as a consequence of the headlights: the sub all but
 * settles (0.684), the lenses ignite (to 0.70), the beams strengthen and their front travels out to the copy, and as
 * the light reaches it the label shows (from 0.709), then the headline word by word, the body and the CTA, all shown
 * before the Stage 4 rest itself (0.75). It holds over the settled composition and leaves as one block, moving up, as
 * Stage 4 → 5 begins (0.795), gone at 0.815, while the beams (which start to fade at 0.80) are still on.
 */
export const DEEP_WATER_TIMING: StagedTiming = {
  label: [BEAMS_AT_COPY, 0.716],
  headline: [0.712, 0.731],
  word: 0.007,
  body: [0.726, 0.737],
  cta: [0.734, 0.744],
  out: [0.795, 0.815],
}

/** Stage 4's copy at a visual progress, part by part, as Stage 3's (see integrationReveal). */
export function deepWaterReveal(vp: number) {
  return stagedReveal(vp, DEEP_WATER_TIMING, DEEP_WATER_WORDS)
}

/** Stage 5's copy: the content's Team chapter and its statistics, unchanged. */
export const TEAM_COPY = CHAPTERS.find((c) => c.id === 'team')!

/** Its headline, word by word, in the content's own lines. */
export const TEAM_WORDS: readonly (readonly string[])[] = TEAM_COPY.title.map((line) => line.split(' '))

/**
 * When each part of Stage 5's copy shows, in visual progress. The turn into the overhead composition is 95% done at
 * about 0.944 and still at 0.955; the label begins there, the headline follows word by word, then the body, the three
 * statistics one after another and the CTA, all shown by 0.986, so the last stretch of the page already shows it
 * complete. It never leaves: it holds to the end of the page.
 */
export const TEAM_TIMING: StagedTiming = {
  label: [0.944, 0.952],
  headline: [0.948, 0.968],
  word: 0.008,
  body: [0.964, 0.974],
  stats: [0.97, 0.982],
  stat: 0.008,
  cta: [0.978, 0.986],
  out: null,
}

/** Stage 5's copy at a visual progress, part by part (the statistics between the body and the CTA). */
export function teamReveal(vp: number) {
  return stagedReveal(vp, TEAM_TIMING, TEAM_WORDS, TEAM_COPY.stats?.length ?? 0)
}
