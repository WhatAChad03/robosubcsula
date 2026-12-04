import type { Chapter } from '../../content/copy'

/**
 * The page's five stages, by their ids (Hero, then chapters 01–04): the footer's "Back to top" (#top) and the wordmark
 * lead to the first; the older stage addresses (/#vehicle …) still open at theirs. (The navbar and the CTAs lead to the
 * detail pages.)
 */
export const STAGE_IDS = ['top', 'vehicle', 'engineering', 'competition', 'team'] as const
export type StageId = (typeof STAGE_IDS)[number]

/** The stage a hash names (with or without its #), or null. */
export function stageFromHash(hash: string): StageId | null {
  const id = hash.replace(/^#/, '')
  return (STAGE_IDS as readonly string[]).includes(id) ? (id as StageId) : null
}

/**
 * The stage a link leads to on this page: `#team`, this page's own address with a stage hash (`/#team`), or this page's
 * own address alone (the wordmark's `/`: the Hero); else null.
 */
export function stageOfLink(href: string): StageId | null {
  if (href.startsWith('#')) return stageFromHash(href)
  try {
    const url = new URL(href, location.href)
    if (url.origin !== location.origin || url.pathname !== location.pathname) return null
    return url.hash ? stageFromHash(url.hash) : 'top'
  } catch {
    return null
  }
}

/** A chapter's CTA, only when it leads somewhere else: a link to its own chapter is no destination (none yet). */
export function ctaDestination(chapter: Chapter) {
  return chapter.cta.href === `#${chapter.id}` ? null : chapter.cta
}

export interface StageNavigation {
  /** where the window scrolls to show a stage (px) */
  top(id: StageId): number
  /** what takes focus after a keyboard jump to a stage */
  target(id: StageId): HTMLElement | null
  /** a stage to open at instead of the hash's (the static page taking over from a failed dive, where its reader was) */
  initial?: StageId | null
}

/**
 * In-page links to the stages (#top … #team, and the wordmark), on the realtime page and its static fallback alike. A click scrolls
 * straight to the stage's place, instantly (on the realtime page the visual progress then plays the approved
 * transition there, as for any jump of the scroll), and adds a history entry; after a keyboard activation focus moves
 * to the stage. A URL with a stage hash loads at that stage; back and forward return to each entry's stage, or to the
 * exact place it was left. Returns the uninstaller.
 */
export function installStageNavigation(nav: StageNavigation) {
  const prevRestore = history.scrollRestoration
  history.scrollRestoration = 'manual' // the stage (or the saved place) decides where a page entry shows
  const jump = (top: number) => window.scrollTo({ top, behavior: 'instant' })
  const save = () => history.replaceState({ ...(history.state ?? {}), y: window.scrollY }, '')

  const initial = nav.initial ?? stageFromHash(location.hash)
  if (initial) jump(nav.top(initial))
  else if (typeof history.state?.y === 'number') jump(history.state.y)

  const onClick = (e: MouseEvent) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    const a = (e.target as Element | null)?.closest?.('a[href]')
    const id = a ? stageOfLink(a.getAttribute('href') ?? '') : null
    if (!id) return
    e.preventDefault()
    save()
    if (location.hash !== `#${id}`) history.pushState({ y: null }, '', `#${id}`)
    jump(nav.top(id))
    if (e.detail === 0) nav.target(id)?.focus({ preventScroll: true })
  }
  const onPop = (e: PopStateEvent) => {
    const y = (e.state as { y?: unknown } | null)?.y
    if (typeof y === 'number') jump(y)
    else jump(nav.top(stageFromHash(location.hash) ?? 'top'))
  }
  document.addEventListener('click', onClick)
  window.addEventListener('popstate', onPop)
  window.addEventListener('pagehide', save)
  let installed = true
  return () => {
    if (!installed) return
    installed = false
    document.removeEventListener('click', onClick)
    window.removeEventListener('popstate', onPop)
    window.removeEventListener('pagehide', save)
    history.scrollRestoration = prevRestore
  }
}
