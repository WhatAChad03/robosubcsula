import { afterEach, describe, expect, it, vi } from 'vitest'
import { afterFade, BOOT_COPY_ID, BOOT_STILLS, BOOT_TONES, bootView, endBoot, FADE_MS, FADE_SPARE_MS, goLive, HERO_STILL_MAX, showBoot, startBoot, stillQuery, stillSize, toneAt } from './bootPoster'

const html = document.documentElement
afterEach(() => {
  endBoot()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('the loading view (see ./bootPoster)', () => {
  it('shows the Hero still only within the Hero hold, the stages’ own tones beyond it', () => {
    expect(bootView(0)).toEqual({ mode: 'poster', tone: 'rgb(138, 167, 188)' })
    expect(bootView(HERO_STILL_MAX).mode).toBe('poster')
    expect(bootView(HERO_STILL_MAX + 0.001).mode).toBe('plain')
    // each stage at rest has its own tone; between them, between
    expect([0, 0.25, 0.5, 0.75, 1].map(toneAt)).toEqual(BOOT_TONES.map((h) => `rgb(${[1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)).join(', ')})`))
    expect(toneAt(0.125)).toBe('rgb(72, 129, 165)')
    expect(toneAt(-1)).toBe(toneAt(0))
    expect(toneAt(2)).toBe(toneAt(1))
  })

  it('moves with the scroll only until the handoff, and loads the still only once the Hero is reached', () => {
    startBoot('plain')
    expect(html.hasAttribute('data-still')).toBe(false)
    showBoot(bootView(0.5))
    expect(html.getAttribute('data-boot')).toBe('plain')
    showBoot(bootView(0))
    expect(html.getAttribute('data-boot')).toBe('poster')
    expect(html.hasAttribute('data-still')).toBe(true)
    goLive()
    showBoot(bootView(0.5)) // (the handoff has begun: the view is the canvas's now)
    expect(html.getAttribute('data-boot')).toBe('poster')
    endBoot()
    for (const a of ['data-boot', 'data-live', 'data-still']) expect(html.hasAttribute(a)).toBe(false)
    expect(html.style.getPropertyValue('--boot-tone')).toBe('')
  })

  it("drops index.html's first-paint copy of the Hero and the navbar once the boot is over", () => {
    const layer = Object.assign(document.createElement('div'), { id: BOOT_COPY_ID })
    document.body.append(layer)
    startBoot('poster')
    expect(layer.isConnected).toBe(true)
    endBoot()
    expect(layer.isConnected).toBe(false)
    endBoot() // (gone already: nothing to do)
  })

  it('reports the fade done only when both layers are fully transparent (their transitionend), or by its fallback', () => {
    vi.useFakeTimers()
    const done = vi.fn()
    let opacity = '0.4'
    vi.spyOn(window, 'getComputedStyle').mockImplementation(() => ({ opacity }) as CSSStyleDeclaration)
    afterFade(done)
    const end = (pseudoElement: string) => {
      const e = new Event('transitionend') as TransitionEvent
      Object.assign(e, { propertyName: 'opacity', pseudoElement })
      document.body.dispatchEvent(e)
    }
    end('::after') // a layer's transition ended, but the picture is not gone yet
    expect(done).not.toHaveBeenCalled()
    opacity = '0'
    end('::before')
    expect(done).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(FADE_MS + FADE_SPARE_MS)
    expect(done).toHaveBeenCalledTimes(1)
    // no transitionend at all (transitions off, a background tab): the fallback
    const late = vi.fn()
    afterFade(late)
    vi.advanceTimersByTime(FADE_MS + FADE_SPARE_MS - 1)
    expect(late).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(late).toHaveBeenCalledTimes(1)
    // cancelled (the page left): never
    const never = vi.fn()
    afterFade(never)()
    vi.advanceTimersByTime(5000)
    expect(never).not.toHaveBeenCalled()
  })

  it('orders the stills by shape, each applying from (a hair under) its own shape, sized to the canvas\u2019s width', () => {
    const shapes = BOOT_STILLS.map((s) => s.w / s.h)
    expect(shapes).toEqual([...shapes].sort((a, b) => a - b))
    expect(BOOT_STILLS).toHaveLength(13)
    expect(stillQuery({ w: 1920, h: 1080 })).toBe('(min-aspect-ratio: 17747/10000)')
    expect(stillSize({ w: 1920, h: 1080 })).toBe('max(100vw, calc(100vh * 1.7778)) auto')
  })
})
