import { describe, expect, it } from 'vitest'
import { navBackdrop } from './navBackdrop'

// a 900px-tall desktop: navbar 79px, chapter bar 56px
const base = { navH: 79, barH: 56, stageTop: 0, barTop: 5000, barBottom: 5056, lightTop: 5056, lightBottom: 7000 }

describe("the Engineering page's navbar backdrop", () => {
  it('is clear over the pinned opening (the water shows behind the navbar), from its first screen to its last', () => {
    expect(navBackdrop(base)).toEqual({ mode: 'clear', height: 79, tone: 'dark', barClip: 0 })
    // the chapter bar right under the navbar, but the stage still pinned: still clear
    expect(navBackdrop({ ...base, barTop: 900, barBottom: 956 }).mode).toBe('clear')
  })

  it('appears behind the navbar alone once the opening scrolls on, before the chapter bar arrives', () => {
    const s = navBackdrop({ ...base, stageTop: -300, barTop: 600, barBottom: 656, lightTop: 656 })
    expect(s).toEqual({ mode: 'backdrop', height: 79, tone: 'dark', barClip: 0 })
  })

  it('covers both rows as one backdrop once the chapter bar is stuck under the navbar', () => {
    const s = navBackdrop({ ...base, stageTop: -900, barTop: 79, barBottom: 135, lightTop: -200 })
    expect(s.mode).toBe('backdrop')
    expect(s.height).toBe(135)
    expect(s.barClip).toBe(0)
  })

  it('takes a light tone (navy text) over the light Mechanical chapter, and dark elsewhere', () => {
    const stuck = { ...base, stageTop: -900, barTop: 79, barBottom: 135 }
    expect(navBackdrop({ ...stuck, lightTop: -400, lightBottom: 1200 }).tone).toBe('light')
    // the light chapter still below the rows, or already gone above them
    expect(navBackdrop({ ...stuck, lightTop: 300, lightBottom: 1900 }).tone).toBe('dark')
    expect(navBackdrop({ ...stuck, lightTop: -2000, lightBottom: 20 }).tone).toBe('dark')
    // never light over the opening
    expect(navBackdrop({ ...base, lightTop: -10, lightBottom: 900 }).tone).toBe('dark')
  })

  it('shrinks with the chapter bar as the chapters end, and clips the bar where it passes under the navbar', () => {
    const leaving = navBackdrop({ ...base, stageTop: -9000, barTop: 50, barBottom: 106, lightTop: -9000, lightBottom: -8000 })
    expect(leaving).toEqual({ mode: 'backdrop', height: 106, tone: 'dark', barClip: 29 })
    const gone = navBackdrop({ ...base, stageTop: -9000, barTop: -40, barBottom: 16, lightTop: -9000, lightBottom: -8000 })
    expect(gone.height).toBe(79)
    expect(gone.barClip).toBe(56)
  })
})
