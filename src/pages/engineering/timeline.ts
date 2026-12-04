// The Engineering page's pinned opening: its pacing (TIMELINE) and what is on screen at any point of its scroll
// (openingState). Opening.tsx turns the scroll through the opening's track into a progress p, 0 at the top of the track
// and 1 where the page scrolls on, calls openingState(p) once per animation frame and applies the result: which
// rendered frame of the camera move to draw, how far each piece of text and each highlight is in, where the vehicle
// sits and how deep the water is. Pure, so it is checked without a browser (timeline.test.ts).
//
// Because everything is a function of p alone, scrolling back plays the opening backwards, and the model, the words,
// the chapter mark and the highlights can never disagree.
import { BEATS, SEQUENCE } from './engineering'

/**
 * The opening's pacing, in screens of scrolling: the heading, then three times a camera move and a hold on a
 * discipline, then the vehicle settles for the overview, which stays a while. Only the proportions matter here: how
 * long the whole opening takes is its track's height in engineering.css (.ep-open: 565svh, 470svh in one column, i.e.
 * the 4.65 screens these add up to, plus the screen the stage fills).
 */
const SPANS = { intro: 0.25, move: 0.5, hold: 0.7, exit: 0.45, rest: 0.35 }
/** (screens) how long words take to come in or go, the pause between one going and the next coming, the highlights' fade */
const TEXT_FADE = 0.1
const TEXT_PAUSE = 0.015
const HIGHLIGHT_FADE = 0.12

/** [start, end] of a change, as fractions of the opening's scroll */
type Span = readonly [number, number]
/** [in from, fully in, out from, fully out] */
type InOut = readonly [number, number, number, number]

function buildTimeline() {
  const total = SPANS.intro + 3 * (SPANS.move + SPANS.hold) + SPANS.exit + SPANS.rest
  const fraction = (screens: number) => screens / total
  const moves: Span[] = [0, 1, 2].map((k) => {
    const start = SPANS.intro + k * (SPANS.move + SPANS.hold)
    return [fraction(start), fraction(start + SPANS.move)] as const
  })
  const exitStart = fraction(SPANS.intro + 3 * (SPANS.move + SPANS.hold))
  const exitHalf = fraction(SPANS.exit / 2)
  // Where one piece of text hands over to the next: halfway through each camera move (so a discipline's words stay up
  // until the camera is on its way to the next), and halfway through the exit. The chapter mark changes at the same points.
  const handovers = [...moves.map(([a, b]) => (a + b) / 2), exitStart + exitHalf]
  const [pause, fade] = [fraction(TEXT_PAUSE), fraction(TEXT_FADE)]
  const beats: InOut[] = [0, 1, 2].map((k) => [handovers[k] + pause, handovers[k] + pause + fade, handovers[k + 1] - pause - fade, handovers[k + 1] - pause] as const)
  // A discipline's highlight is drawn for its held view only, so it shows only while the camera is held there.
  const leave = [moves[1][0], moves[2][0], exitStart]
  const lit: InOut[] = moves.map(([, arrive], k) => [arrive, arrive + fraction(HIGHLIGHT_FADE), leave[k] - fraction(HIGHLIGHT_FADE), leave[k]] as const)
  const releaseIn: Span = [handovers[3] + pause, handovers[3] + pause + fade]
  return {
    /** each camera move, from one held view to the next */
    moves,
    /** the vehicle settling for the overview: from the end of the last hold until the overview is fully in */
    exit: [exitStart, releaseIn[1]] as Span,
    /** where the words and the chapter mark hand over: the heading to 01, 01 to 02, 02 to 03, 03 to the overview */
    handovers,
    /** the heading goes just before the first hand-over */
    introOut: [handovers[0] - pause - fade, handovers[0] - pause] as Span,
    /** each discipline's words (never two at once; in full from before its camera arrives until it leaves) */
    beats,
    /** each discipline's highlight */
    lit,
    /** the overview comes in (and stays for the rest) */
    release: releaseIn,
  }
}

/** The opening's timeline, as fractions of its scroll. */
export const TIMELINE = buildTimeline()

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v))
/** how far p is through [a, b], 0 to 1 */
const progress = (p: number, a: number, b: number) => clamp((p - a) / (b - a))
const smooth = (t: number) => t * t * (3 - 2 * t)
/** how far something that comes in and goes out over `w` is shown at p */
const shownAt = (p: number, [a, b, c, d]: InOut) => Math.min(progress(p, a, b), 1 - progress(p, c, d))

export interface OpeningState {
  /** the rendered frame (fractional: the nearest loaded one is drawn) */
  frame: number
  /** the heading: 1 shown, 0 gone */
  intro: number
  /** each beat's words: shown (0-1) and its rise (px, + below its place, - above) */
  beats: { shown: number; rise: number }[]
  /** each beat's lit parts (0-1) */
  lit: number[]
  /** the overview at the end (0-1) */
  release: number
  /** the vehicle: sideways (fraction of the stage's width), up (fraction of its height), scale */
  vehicle: { x: number; y: number; scale: number }
  /** the water behind: how far it has risen (fraction of its height) and how dark (0-1) */
  water: { rise: number; dark: number }
  /** the discipline marked on the rail (0-2), or -1 before the first and after the last */
  active: number
}

/**
 * The opening at scroll p. `narrow`: one column (the words under the vehicle, never beside it), so the vehicle stays
 * centred and rises a little instead of moving aside.
 */
export function openingState(p: number, narrow = false): OpeningState {
  p = clamp(p)
  const { moves, exit, handovers, introOut, beats, lit, release } = TIMELINE
  // the camera: held at each view, moving between them (the rendered frames are eased already, so this is linear)
  let frame = 0
  moves.forEach(([a, b], k) => { if (p >= a) frame = (k + progress(p, a, b)) * SEQUENCE.framesPerMove })

  const beatState = beats.map((w) => ({
    shown: shownAt(p, w),
    rise: (1 - smooth(progress(p, w[0], w[1]))) * 48 - smooth(progress(p, w[2], w[3])) * 48,
  }))
  // the discipline marked: changes exactly where its words hand over (so it agrees with them both ways)
  const passed = handovers.filter((h) => p >= h).length
  const active = passed >= 1 && passed <= BEATS.length ? passed - 1 : -1

  // the vehicle steps aside for the words while the disciplines are shown, and settles back, smaller and higher, for
  // the overview (which sits under it, clear of it)
  const aside = smooth(progress(p, moves[0][0], moves[0][1])) * (1 - smooth(progress(p, exit[0], exit[1])))
  const end = smooth(progress(p, exit[0], exit[1]))
  const vehicle = narrow
    ? { x: 0, y: -0.07 * aside - 0.12 * end, scale: 1 - 0.22 * end }
    : { x: 0.15 * aside, y: -0.02 * aside - 0.17 * end, scale: 1 - 0.04 * aside - 0.4 * end }

  return {
    frame: Math.min(frame, SEQUENCE.frames - 1),
    intro: 1 - smooth(progress(p, introOut[0], introOut[1])),
    beats: beatState,
    lit: lit.map((w) => shownAt(p, w)),
    release: smooth(progress(p, release[0], release[1])),
    vehicle,
    water: { rise: 0.22 * smooth(p), dark: 0.2 + 0.6 * smooth(p) },
    active,
  }
}
