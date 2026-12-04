import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { PAGE_IDS, type PageId } from './content/copy'
import { HOME_POSTER } from './content/media'
import NotFoundPage from './pages/notFound/NotFoundPage'
import DetailPage from './pages/detail/DetailPage'
import EngineeringPage from './pages/engineering/EngineeringPage'
import VehiclePage from './pages/vehicle/VehiclePage'

const HomePage = lazy(() => import('./pages/home/HomePage'))

/** The homepage, the four detail pages, and the Not Found page for every other address. */
export type Route = { page: 'home'; redirect?: '/' } | { page: 'detail'; id: PageId } | { page: 'notFound' }

/** The homepage's old addresses, kept for now: they load the homepage, and the address becomes / (hash kept). */
const HOME_ALIASES = ['/realtime-water-test', '/index.html']

export function resolveRoute(pathname: string): Route {
  const path = pathname.replace(/\/+$/, '')
  if (path === '') return { page: 'home' }
  if (HOME_ALIASES.includes(path)) return { page: 'home', redirect: '/' }
  const id = path.slice(1)
  if ((PAGE_IDS as readonly string[]).includes(id)) return { page: 'detail', id: id as PageId }
  return { page: 'notFound' }
}

/** The route of the current address; an alias is rewritten to / in place (same history entry, query, hash, state). */
export function enterRoute(): Route {
  const route = resolveRoute(location.pathname)
  if (route.page === 'home' && route.redirect) history.replaceState(history.state, '', `${route.redirect}${location.search}${location.hash}`)
  return route
}

/** Which page a route shows (an alias is the homepage). */
const pageOf = (r: Route) => (r.page === 'detail' ? `detail:${r.id}` : r.page)

/**
 * The address a click on a link opens in place, or null when the browser should follow it itself: a plain click
 * (main button, no modifier key) on a link to this site, in this tab.
 */
export function inPlaceLink(e: MouseEvent): URL | null {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return null
  const a = (e.target as Element | null)?.closest?.('a[href]')
  if (!(a instanceof HTMLAnchorElement) || (a.target && a.target !== '_self') || a.hasAttribute('download')) return null
  try {
    const url = new URL(a.getAttribute('href') ?? '', location.href)
    return url.origin === location.origin ? url : null
  } catch {
    return null
  }
}

/** How the page being shown was reached: the first load (or a refresh), a link, or Back/Forward. */
type Arrival = 'load' | 'link' | 'history'

/** Where the current history entry's page was left, as saved in the entry (a link followed from it, a refresh). */
const savedY = () => (typeof history.state?.y === 'number' ? (history.state.y as number) : null)
/** The current history entry's own key (each entry the site opens has one), to remember where its page was left. */
const entryKey = () => (typeof history.state?.key === 'string' ? (history.state.key as string) : null)
const newKey = () => Math.random().toString(36).slice(2, 10)

/**
 * The homepage while its code is still loading: nothing of its own over the animated homepage's loading picture
 * (index.html put it up, see pages/home/bootPoster), else the static page's poster, as before.
 */
export function HomeFallback() {
  if (document.documentElement.hasAttribute('data-boot')) return null
  return (
    <div
      aria-hidden="true"
      style={{
        position: 'fixed', inset: 0,
        background: `url(${HOME_POSTER.src}) center / cover, linear-gradient(#9cc8ec 0%, #e9f0ef 48%, #6f8fa0 52%, #1d4a66 100%)`,
      }}
    />
  )
}

/**
 * The site: the page of the current address, and the pages the site's links lead to, opened in place (one document:
 * the history API, no router library). A link to another page adds a history entry and opens that page at its top,
 * its heading focused (a detail page's); Back and Forward return to each entry's page where it was left; a refresh
 * keeps the place. Each entry keeps its place in its state (`y`, as the homepage's stage navigation does), saved as
 * the page is left by a link, and on a detail page also once its scroll comes to rest (a refresh keeps that: Chrome
 * drops history writes made as the page unloads); a detail page left by Back or Forward (when its entry can no longer
 * be written) is remembered by its entry's key for as long as the site is open. The homepage places itself (its stage navigation: the saved place, or the hash's stage), from a
 * scroll already at the top, so a detail page's scroll never carries into the dive's progress. Links within a page are
 * its own (the homepage's stages; on a detail page, "Back to top" and a link to itself return to its top).
 */
export function Root({ route: initial }: { route: Route }) {
  const [view, setView] = useState<{ route: Route; arrival: Arrival }>({ route: initial, arrival: 'load' })
  // the detail (or Not Found) page on screen and its entry's key (none for the homepage, which keeps its own places),
  // and where each such entry's page was left
  const shown = useRef<string | null>(null)
  const places = useRef(new Map<string, number>())

  useEffect(() => {
    const prevRestore = history.scrollRestoration
    history.scrollRestoration = 'manual' // each page entry is placed here (or by the homepage itself)
    const remember = () => shown.current && places.current.set(shown.current, window.scrollY)
    const save = () => {
      remember()
      history.replaceState({ ...(history.state ?? {}), y: window.scrollY }, '')
    }
    const toTop = (focus: boolean) => {
      window.scrollTo({ top: 0, behavior: 'instant' })
      if (focus) document.querySelector<HTMLElement>('[data-route-focus]')?.focus({ preventScroll: true })
    }
    const onClick = (e: MouseEvent) => {
      const url = inPlaceLink(e)
      if (!url) return
      const next = resolveRoute(url.pathname)
      if (pageOf(next) === pageOf(resolveRoute(location.pathname))) {
        // a link within this page: the homepage's are its own (its stages); a detail page's top is its own
        if (next.page === 'home' || (url.hash && url.hash !== '#top')) return
        e.preventDefault()
        toTop(e.detail === 0)
        return
      }
      e.preventDefault()
      save()
      history.pushState({ y: null, key: newKey() }, '', `${url.pathname}${url.search}${url.hash}`)
      setView({ route: enterRoute(), arrival: 'link' })
    }
    // a detail page's place, written into its own entry once its scroll comes to rest (never into another's)
    let idle = 0
    const onScroll = () => {
      if (!shown.current) return
      window.clearTimeout(idle)
      idle = window.setTimeout(() => {
        if (shown.current && entryKey() === shown.current) history.replaceState({ ...(history.state ?? {}), y: window.scrollY }, '')
      }, 150)
    }
    const onPop = () => {
      window.clearTimeout(idle)
      remember() // (the window is still where the page being left was)
      const route = enterRoute()
      setView((v) => (pageOf(v.route) === pageOf(route) ? v : { route, arrival: 'history' }))
    }
    document.addEventListener('click', onClick)
    window.addEventListener('popstate', onPop)
    window.addEventListener('pagehide', save)
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.clearTimeout(idle)
      window.removeEventListener('scroll', onScroll)
      document.removeEventListener('click', onClick)
      window.removeEventListener('popstate', onPop)
      window.removeEventListener('pagehide', save)
      history.scrollRestoration = prevRestore
    }
  }, [])

  // the new page's place, before it is painted (and before the homepage's own effects read the scroll)
  useLayoutEffect(() => {
    const { route, arrival } = view
    if (route.page === 'home') {
      shown.current = null
      // from the top: the homepage's stage navigation then goes to the saved place or the hash's stage
      if (arrival !== 'load') window.scrollTo({ top: 0, behavior: 'instant' })
      return
    }
    if (!entryKey()) history.replaceState({ ...(history.state ?? {}), key: newKey() }, '')
    shown.current = entryKey()
    const y = arrival === 'link' ? 0 : (places.current.get(shown.current!) ?? savedY())
    if (arrival !== 'load' || y !== null) window.scrollTo({ top: y ?? 0, behavior: 'instant' })
    if (arrival !== 'load') document.querySelector<HTMLElement>('[data-route-focus]')?.focus({ preventScroll: true })
  }, [view])

  const { route } = view
  if (route.page === 'home') {
    return (
      <Suspense fallback={<HomeFallback />}>
        <HomePage />
      </Suspense>
    )
  }
  if (route.page === 'detail') {
    if (route.id === 'vehicle') return <VehiclePage />
    if (route.id === 'engineering') return <EngineeringPage />
    return <DetailPage key={route.id} id={route.id} />
  }
  return <NotFoundPage />
}
