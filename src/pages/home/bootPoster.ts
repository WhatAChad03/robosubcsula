/**
 * The animated homepage's loading picture: the live Hero itself at visual progress 0 (the canvas alone, at clock 0,
 * rendered by the scene and saved as a still), shown from the very first paint until the scene's first complete frame,
 * then faded away over the live canvas, which by then draws the same picture (its clock is held at 0 until the
 * picture is gone, and only then starts: see WaterScene.startMotion).
 *
 * It lives outside React, so it is there before any script of the app has run: index.html sets `data-boot` on <html>
 * (this file's bootMode, repeated there in plain script) and its inline styles draw the picture (body::before), a plain
 * tone over it (body::after, shown away from the Hero) and keep the canvas hidden. While the scene loads the page
 * keeps the view true to the scroll (bootView): the picture only at the Hero, the stage's own tone anywhere else (never
 * the Hero's sub over another stage), then `data-live` for the handoff, and nothing once it is over; the static page
 * (narrow screens, reduced motion, no WebGL, a failed scene) clears it at once.
 *
 *   data-boot="poster"  the picture over the hidden canvas, on the page background its dominant colour
 *   data-boot="plain"   the tone of the stage in view instead (--boot-tone), crossfaded over the picture
 *   data-live           the canvas shown, the picture (or tone) fading out (FADE_MS, ease-out); the scene's clock and
 *                       propellers stay at 0 until it is gone (afterFade), so canvas and picture are one still
 *
 * The Hero's copy and the navbar are there from the first paint too: index.html draws a copy of them (BOOT_COPY_ID, its
 * own markup and home.css's rules for them, shown only with the picture), a picture only (hidden from assistive
 * technology, nothing in it to focus or follow), until the page's own are in: the page drops it in the same commit as
 * it adds them (dropBootCopy), so the next frame paints them in its place, and never both.
 */

/** The dive's raw scroll up to which the Hero still holds (its copy starts to fade after it, the sub soon moves). */
export const HERO_STILL_MAX = 0.01

/**
 * Each stage's tone (the mean colour of its approved frame: the Hero's is the still's), for the plain view away from
 * the Hero while loading, between them by the scroll.
 */
export const BOOT_TONES = ['#8aa7bc', '#065b8e', '#04436f', '#132236', '#081423'] as const

const rgbOf = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))

/** The tone at a raw scroll of the dive (0–1): the stages' tones, between them by where the scroll is. */
export function toneAt(raw: number) {
  const x = Math.min(1, Math.max(0, raw)) * (BOOT_TONES.length - 1)
  const i = Math.min(BOOT_TONES.length - 2, Math.floor(x))
  const a = rgbOf(BOOT_TONES[i])
  const b = rgbOf(BOOT_TONES[i + 1])
  return `rgb(${a.map((v, k) => Math.round(v + (b[k] - v) * (x - i))).join(', ')})`
}

/** The view while loading at a raw scroll: the still at the Hero, the stage's tone anywhere else. */
export function bootView(raw: number): { mode: BootMode; tone: string } {
  return { mode: raw <= HERO_STILL_MAX ? 'poster' : 'plain', tone: toneAt(raw) }
}

/**
 * The stills, each rendered by the live scene at clock 0 at its own viewport, at the sharpest pixel ratio the canvas
 * allows there, in order of shape (width ÷ height). The Hero's sub is placed by the screen's width (its centre 74%
 * across and 36% down, its width 47% of the screen's), so a still is drawn at the canvas's width with its 36% line on
 * the screen's 36% line (stillSize, and `left 36%` in index.html): the sub then keeps its place and size on screens of
 * other shapes, and only the water under it (which it rides) drifts with the shape. Each screen takes the widest
 * still that is not wider than itself (within STILL_SLACK, so a still never leaves a gap): the canonical sizes, the
 * maximised browsers of common screens and the window the page was reviewed in, measured within 4 px of the live sub
 * (see the report). Narrower than the first still, the first (sized to cover).
 */
export const BOOT_STILLS = [
  { file: '/media/hero-loading-5x4.webp', w: 1280, h: 1024 },
  { file: '/media/hero-loading-4x3.webp', w: 1024, h: 768 },
  { file: '/media/hero-loading-1350x900.webp', w: 1350, h: 900 },
  { file: '/media/hero-loading-16x10.webp', w: 1440, h: 900 },
  { file: '/media/hero-loading-1728x990.webp', w: 1728, h: 990 },
  { file: '/media/hero-loading-16x9.webp', w: 1920, h: 1080 },
  { file: '/media/hero-loading-1665x900.webp', w: 1665, h: 900 },
  { file: '/media/hero-loading-1728x900.webp', w: 1728, h: 900 },
  { file: '/media/hero-loading-2560x1313.webp', w: 2560, h: 1313 },
  { file: '/media/hero-loading-1920x969.webp', w: 1920, h: 969 },
  { file: '/media/hero-loading-1470x695.webp', w: 1470, h: 695 },
  { file: '/media/hero-loading-1980x900.webp', w: 1980, h: 900 },
  { file: '/media/hero-loading-64x27.webp', w: 2560, h: 1080 },
] as const
export const STILL_SLACK = 0.003

/** The media query from which a still applies (the first applies to every shape below the second's). */
export function stillQuery(still: { w: number; h: number }) {
  return `(min-aspect-ratio: ${Math.floor((still.w / still.h - STILL_SLACK) * 10000)}/10000)`
}

/** Its size: the canvas's width (taller screens than it, the screen's height), its own shape kept. */
export function stillSize(still: { w: number; h: number }) {
  return `max(100vw, calc(100vh * ${(still.w / still.h).toFixed(4)})) auto`
}

/** The picture's fade-out once the scene's first complete frame is on screen (ms). */
export const FADE_MS = 260

export type BootMode = 'poster' | 'plain'

/**
 * How the dive opens: on the Hero (the picture), unless the page is opening somewhere else in the dive (a stage
 * address other than #top, or a place saved in its history entry), where the picture would not match (its navy).
 */
export function bootMode(hash: string, state: unknown): BootMode {
  const y = (state as { y?: unknown } | null)?.y
  return (!hash || hash === '#top') && !(typeof y === 'number' && y > 0) ? 'poster' : 'plain'
}

const root = () => document.documentElement

/** The loading state: index.html's, or set by the page when it opens the dive without a load (a link from another page). */
export function startBoot(mode: BootMode) {
  if (!root().hasAttribute('data-boot')) {
    root().setAttribute('data-boot', mode)
    if (mode === 'poster') root().setAttribute('data-still', '')
  }
  root().removeAttribute('data-live')
}

/** While loading: the view for the scroll (see bootView); nothing once the handoff has begun. */
export function showBoot(view: { mode: BootMode; tone: string }) {
  if (!root().hasAttribute('data-boot') || root().hasAttribute('data-live')) return
  if (root().getAttribute('data-boot') !== view.mode) root().setAttribute('data-boot', view.mode)
  // (the still loads only once the Hero is reached; it then stays under the tone, for a return to the Hero)
  if (view.mode === 'poster') root().setAttribute('data-still', '')
  if (root().style.getPropertyValue('--boot-tone') !== view.tone) root().style.setProperty('--boot-tone', view.tone)
}

/** The scene's first complete frame is on screen: the canvas shows, the picture fades. */
export function goLive() {
  if (root().hasAttribute('data-boot')) root().setAttribute('data-live', '')
}

/**
 * Calls `done` once the picture's fade has finished: the transitionend that leaves both of its layers (the still,
 * the tone) fully transparent, or, if that never comes (transitions off, a background tab), after FADE_MS +
 * FADE_SPARE_MS. Returns a canceller.
 */
export const FADE_SPARE_MS = 250
export function afterFade(done: () => void) {
  let over = false
  const finish = () => {
    if (over) return
    over = true
    document.body.removeEventListener('transitionend', onEnd)
    window.clearTimeout(timer)
    done()
  }
  const gone = (pseudo: string) => getComputedStyle(document.body, pseudo).opacity === '0'
  const onEnd = (e: TransitionEvent) => {
    if (e.propertyName === 'opacity' && e.pseudoElement && gone('::before') && gone('::after')) finish()
  }
  document.body.addEventListener('transitionend', onEnd)
  const timer = window.setTimeout(finish, FADE_MS + FADE_SPARE_MS)
  return () => {
    over = true
    document.body.removeEventListener('transitionend', onEnd)
    window.clearTimeout(timer)
  }
}

/** index.html's first-paint copy of the Hero's copy and the navbar (see above). */
export const BOOT_COPY_ID = 'boot-copy'

/** The page's own Hero copy and navbar are in (or the boot is over): index.html's copy of them goes. */
export function dropBootCopy() {
  document.getElementById(BOOT_COPY_ID)?.remove()
}

/** Over (the fade done), or not wanted (the static page, a failure, leaving the page): no picture, no hidden canvas. */
export function endBoot() {
  dropBootCopy()
  root().removeAttribute('data-boot')
  root().removeAttribute('data-live')
  root().removeAttribute('data-still')
  root().style.removeProperty('--boot-tone')
}

export const booting = () => root().hasAttribute('data-boot')
