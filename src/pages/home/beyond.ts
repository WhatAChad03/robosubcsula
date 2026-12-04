/**
 * After the dive: the pale "Beyond the waterline" section rises from below the screen over the settled Team stage,
 * like an opaque sheet, while Stage 5 stays where it is and recedes a little (scales back, dims and blurs).
 *
 * This has its own scroll range, after the dive's: the dive's visual progress is read against the bottom of its last
 * stage (see WaterScene.setScrollEnd), never against the page's height, so nothing here retimes Hero → Stage 5. Below
 * the dive's five screens comes a reading hold for Stage 5 (BEYOND_HOLD_VH), then the section itself, in the page's
 * normal flow: it enters as the window scrolls on and covers the screen one screen later, exactly with the scroll, and
 * from then on it is ordinary content: it scrolls on like any page, followed by the program index and the footer as
 * plain sections (the only covering transition on the page is this one). Everything here is a pure function of the
 * scroll position.
 */

/** Stage 5's reading hold after it settles, before the section starts to rise (vh). */
export const BEYOND_HOLD_VH = 35

/** Stage 5's response while it is covered (at full cover), and the section's top corners while it rises. */
export const COVER = {
  scale: 0.985,
  /** the darkening laid over Stage 5 (alpha of the page's navy) */
  dim: 0.42,
  /** px */
  blur: 8,
  /** px, the section's top corners while it rises */
  radius: 32,
  /** the corners square off over the last stretch, so the settled section is a plain page under the navbar */
  flatten: [0.9, 1] as const,
}

/**
 * When each part of the section's copy comes up (cover progress), and how far it rises (px): the label and its waterline
 * as soon as they come into view (the section is not a blank sheet for long), the headline once the section has room
 * for it (never whole on a narrow strip), then the body.
 */
export const BEYOND_REVEAL = {
  label: [0.16, 0.28] as const,
  title: [0.3, 0.52] as const,
  body: [0.47, 0.66] as const,
  /** the three columns under the headline, last */
  columns: [0.6, 0.78] as const,
  rise: 28,
  /** the label rises less: it sits well down the section, so it shows as soon as it comes into view */
  labelRise: 12,
}

/** The navbar's crossfade from its underwater white to navy, over the last stretch of the cover (the pale surface reaching it). */
export const NAV_FADE = [0.9, 1] as const

const clamp01 = (x: number) => Math.min(1, Math.max(0, x))
const smooth = (e0: number, e1: number, x: number) => {
  const t = clamp01((x - e0) / (e1 - e0))
  return t * t * (3 - 2 * t)
}

/**
 * How far the section has covered the screen (0–1): 0 while its top is at or below the bottom of the window, 1 once it
 * reaches the top. `sectionTop` is its place in the page (px from the top), so this is the scroll alone.
 */
export function coverProgress(scrollY: number, sectionTop: number, innerHeight: number) {
  if (innerHeight <= 0) return 0
  return clamp01((scrollY - (sectionTop - innerHeight)) / innerHeight)
}

export interface CoverLook {
  /** Stage 5's scale */
  scale: number
  /** the darkening's alpha */
  dim: number
  /** Stage 5's blur, px */
  blur: number
  /** the section's top corner radius, px */
  radius: number
}

/** Stage 5's look and the section's corners at a cover progress (rounded to invisible steps, so 0 and 1 are exact). */
export function coverLook(t: number): CoverLook {
  const k = clamp01(t)
  return {
    scale: Math.round((1 - (1 - COVER.scale) * k) * 1e5) / 1e5,
    dim: Math.round(COVER.dim * k * 1e3) / 1e3,
    blur: Math.round(COVER.blur * k * 100) / 100,
    radius: Math.round(COVER.radius * (1 - smooth(COVER.flatten[0], COVER.flatten[1], k)) * 10) / 10,
  }
}

/** Over how much scroll (px) the navbar takes a backing, once Beyond scrolls on under it as a page. */
export const NAV_BAR_PX = 48

/**
 * The navbar's backing (0–1) once Beyond has covered the screen and scrolls on under it (then the program index and the
 * footer): none up to the moment Beyond settles (so every earlier frame is as it was), then faded in over NAV_BAR_PX of
 * scroll, so the content passing under the bar never runs into its letters.
 */
export function navBacking(scrollY: number, beyondTop: number) {
  if (!Number.isFinite(beyondTop)) return 0
  return Math.round(clamp01((scrollY - beyondTop) / NAV_BAR_PX) * 1000) / 1000
}

/**
 * How far the dark program index has come up behind the navbar (0–1), from where its top edge is on screen: 0 while
 * the edge is below the bar, 1 once it has passed its top; in between, the bar's colours crossfade (the pale page's
 * navy-on-pale to the index's white-on-navy) as the colour boundary crosses it. No transition of its own: only the
 * boundary passing behind the bar.
 */
export function navOverDark(edgeOnScreen: number, barTop: number, barBottom: number) {
  if (!Number.isFinite(edgeOnScreen) || barBottom <= barTop) return 0
  return Math.round(clamp01((barBottom - edgeOnScreen) / (barBottom - barTop)) * 1000) / 1000
}

export interface PartLook { opacity: number; shift: number }

const part = ([a, b]: readonly [number, number], t: number, rise = BEYOND_REVEAL.rise): PartLook => {
  const k = Math.round(smooth(a, b, t) * 1000) / 1000
  return { opacity: k, shift: k === 1 ? 0 : Math.round(rise * (1 - k) * 10) / 10 }
}

/**
 * The section's copy at a cover progress: the label, then the headline, then the body, then the three columns, each
 * rising a little into place.
 */
export function beyondReveal(t: number) {
  return {
    label: part(BEYOND_REVEAL.label, t, BEYOND_REVEAL.labelRise),
    title: part(BEYOND_REVEAL.title, t),
    body: part(BEYOND_REVEAL.body, t),
    columns: part(BEYOND_REVEAL.columns, t),
  }
}

/** How far the navbar has crossfaded to navy (0–1) at a cover progress: continuous, linear in the scroll, 0 and 1 exact. */
export function navToSection(t: number) {
  return Math.round(clamp01((t - NAV_FADE[0]) / (NAV_FADE[1] - NAV_FADE[0])) * 1000) / 1000
}

const rgb = (c: string) => (/rgb\((\d+),\s*(\d+),\s*(\d+)\)/.exec(c) ?? []).slice(1, 4).map(Number)

/** A colour `k` of the way from `from` to `to` (both rgb(…)): exactly `from` at 0 and exactly `to` at 1. */
export function mixRgb(from: string, to: string, k: number) {
  if (k <= 0) return from
  if (k >= 1) return to
  const a = rgb(from)
  const b = rgb(to)
  if (a.length < 3 || b.length < 3) return k < 0.5 ? from : to
  return `rgb(${a.map((x, i) => Math.round(x + (b[i] - x) * k)).join(', ')})`
}
