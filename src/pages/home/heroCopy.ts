import { HERO } from '../../content/copy'

const upper = (s: string) => s.toUpperCase()

/**
 * The Hero copy, in the text-safe space left of the sub; its links lead to the Vehicle and Engineering pages. The site's
 * Hero copy (content/copy.ts), set in capitals as the animated Hero shows it. index.html repeats it for the loading
 * picture (a test checks the two match).
 */
export const HERO_COPY = {
  eyebrow: upper(HERO.eyebrow),
  heading: HERO.title.map(upper),
  body: HERO.body,
  primary: { label: upper(HERO.primary.label), href: HERO.primary.href },
  secondary: { label: upper(HERO.secondary.label), href: HERO.secondary.href },
} as const

/**
 * Where the Hero copy fades and rises out, in visual progress: it is fully shown until the sub's descent begins
 * (1.5%) and gone just after it starts to travel (4.5%), well before the camera reaches the surface.
 */
export const HERO_FADE = { start: 0.01, end: 0.06 }

/** How far (px) the copy rises as it fades out. */
const HERO_RISE = 48

function smooth(e0: number, e1: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)))
  return t * t * (3 - 2 * t)
}

/**
 * The Hero copy's opacity and vertical shift (px, negative = up) at a visual progress. Rounded (opacity to 0.001, the
 * shift to 0.1 px, both invisible steps) so the fade lands exactly on fully shown and fully gone.
 */
export function heroFade(visual: number) {
  const k = Math.round(smooth(HERO_FADE.start, HERO_FADE.end, visual) * 1000) / 1000
  return { opacity: 1 - k, shift: k === 0 ? 0 : Math.round(-HERO_RISE * k * 10) / 10 }
}

/**
 * How much of the strip of the picture behind the navbar's letters must be under the lens's waterline (the picture's
 * one air/water boundary, measured by the scene for the frame being drawn) for white to read better than navy there.
 * Measured behind the navbar: the air view is luma 220 there and the water view 96; mixed in linear light, the strip
 * passes luma 124 (where white and navy read equally well) with 85% of it under the waterline. The same for the same
 * frame in either direction, at any scroll speed; no blend, outline or shadow.
 */
export const NAV_SWITCH = 0.85

export const NAV_INK = 'rgb(12, 34, 80)' // --ink
export const NAV_WHITE = 'rgb(244, 248, 255)' // --white

/**
 * The navbar's text colour for the share of the strip behind its letters that is under the waterline (0–1): solid
 * navy, or solid white from NAV_SWITCH on.
 */
export function navTone(underwater: number) {
  return { color: underwater >= NAV_SWITCH ? NAV_WHITE : NAV_INK }
}
