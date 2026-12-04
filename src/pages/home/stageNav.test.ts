import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ctaDestination, installStageNavigation, STAGE_IDS, stageFromHash, stageOfLink } from './stageNav'
import { CHAPTERS } from '../../content/copy'

describe('stage links', () => {
  it('know the five stages by their ids (the stage addresses, /#team), and nothing else', () => {
    expect(STAGE_IDS).toEqual(['top', 'vehicle', 'engineering', 'competition', 'team'])
    expect(stageFromHash('#team')).toBe('team')
    expect(stageFromHash('team')).toBe('team')
    expect(stageFromHash('#testing')).toBeNull()
    expect(stageFromHash('')).toBeNull()
    expect(stageFromHash('#')).toBeNull()
  })

  it('give each chapter its CTA, to its detail page (never a link to its own chapter)', () => {
    const at = (id: string) => ctaDestination(CHAPTERS.find((c) => c.id === id)!)
    expect(at('vehicle')).toEqual({ label: 'Explore the systems', href: '/vehicle' })
    expect(at('engineering')).toEqual({ label: 'How we build', href: '/engineering' })
    expect(at('competition')).toEqual({ label: 'See the mission', href: '/competition' })
    expect(at('team')).toEqual({ label: 'Meet the team', href: '/team' })
    expect(ctaDestination({ ...CHAPTERS[3], cta: { label: 'Meet the team', href: '#team' } })).toBeNull()
  })
})

describe('stage navigation', () => {
  const tops: Record<string, number> = { top: 0, vehicle: 900, engineering: 1800, competition: 2700, team: 3600 }
  let scrolls: number[]
  let targets: Record<string, HTMLElement>
  let uninstall: () => void
  const install = () => {
    uninstall = installStageNavigation({ top: (id) => tops[id], target: (id) => targets[id] })
  }
  const link = (href: string) => {
    const a = document.createElement('a')
    a.href = href
    a.textContent = href
    document.body.append(a)
    return a
  }
  const click = (el: Element, init: MouseEventInit = {}) => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1, ...init }))

  beforeEach(() => {
    scrolls = []
    vi.spyOn(window, 'scrollTo').mockImplementation(((o: ScrollToOptions) => { scrolls.push(o.top!) }) as typeof window.scrollTo)
    history.replaceState(null, '', '/realtime-water-test')
    targets = Object.fromEntries(STAGE_IDS.map((id) => {
      const s = document.createElement('section')
      s.tabIndex = -1
      document.body.append(s)
      return [id, s]
    }))
  })
  afterEach(() => {
    uninstall?.()
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  it('a click on a stage link scrolls straight to that stage, instantly, and adds it to the history', () => {
    install()
    const before = history.length
    const a = link('#competition')
    expect(click(a)).toBe(false) // handled: no default jump to the fixed copy layer
    expect(scrolls).toEqual([2700])
    expect(location.hash).toBe('#competition')
    expect(history.length).toBe(before + 1)
    expect(window.scrollTo).toHaveBeenLastCalledWith({ top: 2700, behavior: 'instant' })
  })

  it('moves focus to the stage after a keyboard activation (not after a pointer click)', () => {
    install()
    click(link('#vehicle'))
    expect(document.activeElement).not.toBe(targets.vehicle)
    const focus = vi.spyOn(targets.engineering, 'focus')
    click(link('#engineering'), { detail: 0 }) // Enter on a focused link
    expect(document.activeElement).toBe(targets.engineering)
    expect(focus).toHaveBeenCalledWith({ preventScroll: true })
  })

  it('leaves other links, new-tab clicks and unknown hashes to the browser', () => {
    install()
    expect(click(link('#testing'))).toBe(true)
    expect(click(link('#team'), { metaKey: true })).toBe(true)
    expect(click(link('#team'), { button: 1 })).toBe(true)
    expect(click(link('https://example.com/'))).toBe(true)
    expect(scrolls).toEqual([])
  })

  it('a direct URL with a stage hash loads at that stage', () => {
    history.replaceState(null, '', '/realtime-water-test#team')
    install()
    expect(scrolls).toEqual([3600])
    expect(history.scrollRestoration).toBe('manual')
  })

  it('a fallback can start at the stage the reader was at, ahead of the hash and any saved place', () => {
    history.replaceState({ y: 1234 }, '', '/realtime-water-test#team')
    uninstall = installStageNavigation({ top: (id) => tops[id], target: (id) => targets[id], initial: 'engineering' })
    expect(scrolls).toEqual([1800])
    uninstall()
    scrolls = []
    history.replaceState({ y: 1234 }, '', '/realtime-water-test#team')
    uninstall = installStageNavigation({ top: (id) => tops[id], target: (id) => targets[id], initial: null })
    expect(scrolls).toEqual([3600]) // no start of its own: the hash, as usual
  })

  it('back and forward return to each stage, and back to the exact place a page was left', () => {
    install()
    ;(window as unknown as { scrollY: number }).scrollY = 1234 // where the reader had scrolled to
    click(link('#team'))
    click(link('#vehicle'))
    expect(scrolls).toEqual([3600, 900])
    // back to #team: its stage
    history.replaceState({ ...(history.state ?? {}) }, '', '#team')
    window.dispatchEvent(new PopStateEvent('popstate', { state: { y: null } }))
    expect(scrolls.at(-1)).toBe(3600)
    // back to the first entry: the exact place it was left
    history.replaceState(null, '', '/realtime-water-test')
    window.dispatchEvent(new PopStateEvent('popstate', { state: { y: 1234 } }))
    expect(scrolls.at(-1)).toBe(1234)
    // an entry with no stage and no saved place: the top
    window.dispatchEvent(new PopStateEvent('popstate', { state: null }))
    expect(scrolls.at(-1)).toBe(0)
  })

  it('removes itself cleanly', () => {
    const prev = history.scrollRestoration
    install()
    uninstall()
    expect(history.scrollRestoration).toBe(prev)
    expect(click(link('#team'))).toBe(true)
  })
})

describe('stageOfLink', () => {
  it("takes a stage hash, this page's own address with a stage hash or alone (the Hero), and nothing else", () => {
    window.history.replaceState({}, '', '/')
    expect(stageOfLink('#team')).toBe('team')
    expect(stageOfLink('/#vehicle')).toBe('vehicle')
    expect(stageOfLink('/#top')).toBe('top')
    expect(stageOfLink(`${location.origin}/#engineering`)).toBe('engineering')
    expect(stageOfLink('/#beyond')).toBeNull() // not a stage
    expect(stageOfLink('/vehicle#team')).toBeNull() // another page
    expect(stageOfLink('https://www.calstatela.edu/#team')).toBeNull() // another site
    expect(stageOfLink('/')).toBe('top') // the wordmark
    expect(stageOfLink('/vehicle')).toBeNull() // a detail page
  })
})
