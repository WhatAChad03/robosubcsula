// The Engineering page's navbar and how it changes with the scroll.
//
// Over the pinned opening the navbar is clear, the water running up behind it. Once the opening scrolls on, one
// translucent backdrop (.ep-navback, an element of its own under both rows) sits behind the navbar, and behind the
// chapter bar too while that is stuck under it: light with navy text over the light Mechanical chapter, dark with
// white text everywhere else.
//
// navBackdrop() decides that from where things are on screen (pure: navBackdrop.test.ts). useNavBackdrop() measures
// them once per animation frame while scrolling and writes the result onto the page element as data-nav (clear or
// backdrop), data-nav-tone (light or dark), --ep-back-h (how far the backdrop reaches) and --ep-bar-clip (how much of
// the chapter bar has passed under the navbar). engineering.css does the rest ("the navbar" at its top).
import { type RefObject, useEffect } from 'react'

export interface NavBoxes {
  /** the navbar's height, and the chapter bar's */
  navH: number
  barH: number
  /** the top of the opening's stage: 0 while it is pinned (or the page is at its top), negative once it scrolls on */
  stageTop: number
  /** the chapter bar's top and bottom */
  barTop: number
  barBottom: number
  /** the light (Mechanical) chapter's top and bottom */
  lightTop: number
  lightBottom: number
}

export interface NavBackdrop {
  /** clear over the opening; a backdrop everywhere else */
  mode: 'clear' | 'backdrop'
  /** how far down the backdrop reaches: the navbar, or the navbar and the chapter bar under it */
  height: number
  /** what is under the rows: light (navy text) or dark (white text) */
  tone: 'light' | 'dark'
  /** how much of the chapter bar's top is hidden, where it has passed up under the navbar */
  barClip: number
}

export function navBackdrop(b: NavBoxes): NavBackdrop {
  const barClip = Math.min(b.barH, Math.max(0, b.navH - b.barTop))
  if (b.stageTop > -1) return { mode: 'clear', height: b.navH, tone: 'dark', barClip }
  // the bar counts once it has reached the navbar: from then the backdrop runs down to its bottom
  const height = b.barTop > b.navH + 0.5 ? b.navH : Math.min(b.navH + b.barH, Math.max(b.navH, b.barBottom))
  // the tone of what is behind the middle of the rows
  const mid = height / 2
  const tone = b.lightTop <= mid && b.lightBottom > mid ? 'light' : 'dark'
  return { mode: 'backdrop', height, tone, barClip }
}

/** Keeps the navbar's backdrop in step with the scroll: measured and applied once per animation frame. */
export function useNavBackdrop(page: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const el = page.current
    if (!el) return
    let raf = 0
    let last = ''
    const update = () => {
      raf = 0
      const nav = el.querySelector('header.nav')
      const stage = el.querySelector('.ep-open__stage')
      const bar = el.querySelector('.ep-bar')
      const light = el.querySelector('.ep-mech')
      if (!nav || !stage || !bar || !light) return
      const n = nav.getBoundingClientRect()
      const b = bar.getBoundingClientRect()
      const l = light.getBoundingClientRect()
      const s = navBackdrop({
        navH: n.height, barH: b.height, stageTop: stage.getBoundingClientRect().top,
        barTop: b.top, barBottom: b.bottom, lightTop: l.top, lightBottom: l.bottom,
      })
      const key = `${s.mode} ${s.tone} ${s.height.toFixed(1)} ${s.barClip.toFixed(1)}`
      if (key === last) return
      last = key
      el.setAttribute('data-nav', s.mode)
      el.setAttribute('data-nav-tone', s.tone)
      el.style.setProperty('--ep-back-h', `${s.height.toFixed(1)}px`)
      el.style.setProperty('--ep-bar-clip', `${s.barClip.toFixed(1)}px`)
    }
    const request = () => { if (!raf) raf = requestAnimationFrame(update) }
    update()
    window.addEventListener('scroll', request, { passive: true })
    window.addEventListener('resize', request)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('scroll', request)
      window.removeEventListener('resize', request)
    }
  }, [page])
}
