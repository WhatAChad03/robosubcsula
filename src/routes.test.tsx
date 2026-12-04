import { act, render } from '@testing-library/react'
import fs from 'fs'
import path from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enterRoute, HomeFallback, resolveRoute, Root } from './routes'

vi.mock('./pages/home/HomePage', () => ({
  default: () => (
    <main data-testid="home">
      <a href="/vehicle">Vehicle</a>
      <a href="#top">Back to top</a>
    </main>
  ),
}))

const HOME_TITLE = 'RoboSubLA — Cal State LA RoboSub Team'
const HOME_DESCRIPTION = 'RoboSubLA designs, builds and tests autonomous underwater vehicles at Cal State LA.'
let jumps: number[]

beforeEach(() => {
  // the document's head as index.html gives it
  document.title = HOME_TITLE
  const meta = document.createElement('meta')
  meta.name = 'description'
  meta.content = HOME_DESCRIPTION
  document.head.append(meta)
  jumps = []
  vi.spyOn(window, 'scrollTo').mockImplementation(((o: ScrollToOptions) => { jumps.push(o.top ?? NaN) }) as typeof window.scrollTo)
})

afterEach(() => {
  history.replaceState(null, '', '/')
  document.title = HOME_TITLE
  document.head.querySelectorAll('meta[name="description"]').forEach((m) => m.remove())
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const description = () => document.head.querySelector<HTMLMetaElement>('meta[name="description"]')?.content
/** a plain click on the first link with this address (a keyboard activation has detail 0) */
function follow(container: HTMLElement, href: string, init: MouseEventInit = {}) {
  const a = [...container.querySelectorAll<HTMLAnchorElement>('a')].find((l) => l.getAttribute('href') === href)
  if (!a) throw new Error(`no link to ${href}`)
  let followed = true
  act(() => { followed = a.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, detail: 1, ...init })) })
  return followed // true: left to the browser
}
async function start(url: string) {
  history.replaceState(null, '', url)
  const view = render(<Root route={enterRoute()} />)
  await act(async () => {})
  return view
}

describe('routes', () => {
  it('serve the homepage at / and the four detail pages at their addresses (with or without a trailing slash), and nothing else', () => {
    expect(resolveRoute('/')).toEqual({ page: 'home' })
    expect(resolveRoute('')).toEqual({ page: 'home' })
    expect(resolveRoute('//')).toEqual({ page: 'home' })
    for (const id of ['vehicle', 'engineering', 'competition', 'team'] as const) {
      expect(resolveRoute(`/${id}`)).toEqual({ page: 'detail', id })
      expect(resolveRoute(`/${id}/`)).toEqual({ page: 'detail', id })
    }
    for (const p of ['/journey-test', '/model-test', '/realtime-motion-test', '/teams', '/Vehicle', '/vehicle/x', '/testing', '/does-not-exist', '/realtime-water-test/x']) {
      expect(resolveRoute(p), p).toEqual({ page: 'notFound' })
    }
  })

  it('keep /realtime-water-test (and /index.html) for now as aliases of the homepage', () => {
    expect(resolveRoute('/realtime-water-test')).toEqual({ page: 'home', redirect: '/' })
    expect(resolveRoute('/realtime-water-test/')).toEqual({ page: 'home', redirect: '/' })
    expect(resolveRoute('/index.html')).toEqual({ page: 'home', redirect: '/' })
  })

  it('redirect an alias to / in place, keeping the query, the hash and the history entry', () => {
    history.replaceState({ y: 42 }, '', '/realtime-water-test?debug=1#competition')
    const before = history.length
    expect(enterRoute()).toEqual({ page: 'home', redirect: '/' })
    expect(location.pathname + location.search + location.hash).toBe('/?debug=1#competition')
    expect(history.state).toEqual({ y: 42 })
    expect(history.length).toBe(before)
  })

  it('leave the address of the homepage, a detail page and an unknown page alone', () => {
    history.replaceState(null, '', '/#team')
    expect(enterRoute()).toEqual({ page: 'home' })
    expect(location.pathname + location.hash).toBe('/#team')
    history.replaceState(null, '', '/team?ref=x')
    expect(enterRoute()).toEqual({ page: 'detail', id: 'team' })
    expect(location.pathname + location.search).toBe('/team?ref=x')
    history.replaceState(null, '', '/nope')
    expect(enterRoute()).toEqual({ page: 'notFound' })
    expect(location.pathname).toBe('/nope')
  })
})

describe('Root: the pages', () => {
  it('renders the realtime-water homepage for the home route', async () => {
    const { findByTestId, unmount } = render(<Root route={{ page: 'home' }} />)
    expect(await findByTestId('home')).toBeTruthy()
    unmount()
  })

  it("while the homepage's code loads: nothing over the animated homepage's loading picture, else the static poster as before", () => {
    document.documentElement.setAttribute('data-boot', 'poster')
    const booting = render(<HomeFallback />)
    expect(booting.container.innerHTML).toBe('') // (the picture is index.html's, outside the app)
    booting.unmount()
    document.documentElement.removeAttribute('data-boot')
    const plain = render(<HomeFallback />)
    expect(plain.container.querySelector<HTMLElement>('[aria-hidden="true"]')?.style.background).toContain('/media/wailord-scroll-poster.webp')
    plain.unmount()
  })

  it('renders each detail page at its address, loaded directly (with a query string too), titled and described', async () => {
    const want = {
      vehicle: 'Vehicle — RoboSubLA', engineering: 'Engineering — RoboSubLA', competition: 'Competition — RoboSubLA', team: 'Team — RoboSubLA',
    }
    for (const [id, title] of Object.entries(want)) {
      for (const url of [`/${id}`, `/${id}?utm_source=test`]) {
        const { container, unmount } = await start(url)
        expect(container.querySelector('[data-testid="home"]')).toBeNull()
        expect(container.querySelectorAll('h1'), url).toHaveLength(1)
        expect(container.querySelector('[aria-current="page"]')?.getAttribute('href')).toBe(`/${id}`)
        expect(document.title).toBe(title)
        expect(description()).not.toBe(HOME_DESCRIPTION)
        expect(description()!.length).toBeGreaterThan(20)
        // a direct load leaves the place and the focus to the browser
        expect(jumps).toEqual([])
        expect(document.activeElement).toBe(document.body)
        unmount()
        // the homepage's title and description come back with it
        expect(document.title).toBe(HOME_TITLE)
        expect(description()).toBe(HOME_DESCRIPTION)
      }
    }
  })

  it("gives the Not Found page's button the light style of the site's navy pages, over the site-wide .btn", () => {
    const css = fs.readFileSync(path.resolve(__dirname, 'pages/notFound/notFound.css'), 'utf8')
    const rule = css.match(/\.nf-page \.nf-home\s*\{[^}]*\}/)?.[0] ?? ''
    expect(rule).toMatch(/background:\s*var\(--white\)/)
    expect(rule).toMatch(/color:\s*var\(--ink\)/)
  })

  it('renders a branded Not Found page for anything else: titled, not indexed, with a way home', async () => {
    const { container, unmount } = render(<Root route={{ page: 'notFound' }} />)
    await act(async () => {})
    expect(container.querySelector('[data-testid="home"]')).toBeNull()
    expect(container.querySelector('h1')?.textContent).toBe('Page not found.')
    expect(container.querySelector('.eyebrow')?.textContent).toBe('Error 404')
    const brand = container.querySelector<HTMLAnchorElement>('.nav__brand')!
    expect(brand.textContent).toBe('ROBOSUBLA')
    expect(brand.getAttribute('href')).toBe('/')
    const home = [...container.querySelectorAll('main a')].map((a) => [a.textContent, a.getAttribute('href')])
    expect(home).toEqual([['Back to the homepage', '/']])
    expect(container.querySelector('main')).toBeTruthy()
    expect(document.title).toBe('Page not found — RoboSubLA')
    expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex')
    expect(container.textContent).not.toMatch(/@|TODO|contact/i)
    unmount()
    expect(document.head.querySelector('meta[name="robots"]')).toBeNull()
  })
})

describe('Root: moving between pages', () => {
  it('opens a detail page from the homepage in place: a history entry, the top of the page, its heading focused, its title', async () => {
    const { container, getByTestId, unmount } = await start('/')
    vi.stubGlobal('scrollY', 2700) // the reader is down the dive
    const before = history.length
    expect(follow(getByTestId('home'), '/vehicle')).toBe(false)
    expect(location.pathname).toBe('/vehicle')
    expect(history.length).toBe(before + 1)
    expect(container.querySelector('[data-testid="home"]')).toBeNull()
    expect(container.querySelector('h1')?.textContent).toBe('Wailord')
    expect(jumps.at(-1)).toBe(0)
    expect(document.activeElement).toBe(container.querySelector('h1'))
    expect(document.title).toBe('Vehicle — RoboSubLA')
    // the homepage's entry keeps where it was left
    history.back()
    await act(async () => { await new Promise((r) => window.addEventListener('popstate', r, { once: true })) })
    expect(location.pathname).toBe('/')
    expect(history.state?.y).toBe(2700)
    expect(await (async () => container.querySelector('[data-testid="home"]'))()).toBeTruthy()
    expect(document.title).toBe(HOME_TITLE)
    unmount()
  })

  it("goes from each detail page to every other through the navbar, marking the current page, and home by the wordmark", async () => {
    const ids = ['vehicle', 'engineering', 'competition', 'team']
    const { container, unmount } = await start('/vehicle')
    for (const from of ids) {
      for (const to of ids) {
        if (to === from) continue
        follow(container, `/${from}`) // (back to the start page: a link to the page itself only returns to its top)
        if (location.pathname !== `/${from}`) {
          history.pushState(null, '', `/${from}`)
          window.dispatchEvent(new PopStateEvent('popstate', { state: null }))
          await act(async () => {})
        }
        const nav = container.querySelector('header.nav')!
        expect(follow(nav as HTMLElement, `/${to}`), `${from} → ${to}`).toBe(false)
        expect(location.pathname).toBe(`/${to}`)
        expect([...container.querySelectorAll('[aria-current="page"]')].map((a) => a.getAttribute('href'))).toEqual([`/${to}`])
        expect(document.title.startsWith(`${to[0].toUpperCase()}${to.slice(1)} — `)).toBe(true)
        expect(document.activeElement?.tagName).toBe('H1')
      }
    }
    follow(container.querySelector('header.nav') as HTMLElement, '/')
    expect(location.pathname).toBe('/')
    expect(await (async () => container.querySelector('[data-testid="home"]'))()).toBeTruthy()
    expect(jumps.at(-1)).toBe(0) // the homepage opens from the top (its own navigation then places it)
    expect(document.title).toBe(HOME_TITLE)
    unmount()
  })

  it('returns to each page where it was left with Back and Forward, and to the top of a page opened anew', async () => {
    const { container, unmount } = await start('/team')
    vi.stubGlobal('scrollY', 640)
    follow(container, '/competition') // the footer's link
    expect(jumps.at(-1)).toBe(0)
    vi.stubGlobal('scrollY', 300)
    history.back()
    await act(async () => { await new Promise((r) => window.addEventListener('popstate', r, { once: true })) })
    expect(location.pathname).toBe('/team')
    expect(jumps.at(-1)).toBe(640)
    expect(document.title).toBe('Team — RoboSubLA')
    expect(document.activeElement?.tagName).toBe('H1')
    history.forward()
    await act(async () => { await new Promise((r) => window.addEventListener('popstate', r, { once: true })) })
    expect(location.pathname).toBe('/competition')
    expect(jumps.at(-1)).toBe(300)
    expect(document.title).toBe('Competition — RoboSubLA')
    unmount()
  })

  it("saves a detail page's place in its own entry once its scroll comes to rest (a refresh then keeps it)", async () => {
    const { unmount } = await start('/engineering')
    vi.stubGlobal('scrollY', 900)
    act(() => { window.dispatchEvent(new Event('scroll')) })
    expect(history.state?.y).toBeUndefined() // not while scrolling
    await act(async () => { await new Promise((r) => setTimeout(r, 200)) })
    expect(history.state?.y).toBe(900)
    // a pending save never lands in another entry
    vi.stubGlobal('scrollY', 1200)
    act(() => { window.dispatchEvent(new Event('scroll')) })
    history.pushState({ key: 'other' }, '', '/engineering#x')
    await act(async () => { await new Promise((r) => setTimeout(r, 200)) })
    expect(history.state).toEqual({ key: 'other' })
    unmount()
  })

  it('keeps the place of a refreshed page', async () => {
    history.replaceState({ y: 812 }, '', '/engineering')
    const { unmount } = render(<Root route={enterRoute()} />)
    await act(async () => {})
    expect(jumps).toEqual([812])
    unmount()
  })

  it("returns a detail page's Back to top, and a link to itself, to its top without a history entry", async () => {
    const { container, unmount } = await start('/engineering')
    const before = history.length
    expect(follow(container, '#top')).toBe(false)
    expect(jumps.at(-1)).toBe(0)
    expect(location.pathname + location.hash).toBe('/engineering')
    expect(document.activeElement).toBe(document.body) // a pointer click: no focus move
    follow(container, '#top', { detail: 0 }) // Enter: the heading takes focus
    expect(document.activeElement?.tagName).toBe('H1')
    expect(follow(container.querySelector('header.nav') as HTMLElement, '/engineering')).toBe(false)
    expect(history.length).toBe(before)
    unmount()
  })

  it('leaves new-tab clicks, other sites and links within the homepage to the browser (and to the homepage)', async () => {
    const { container, getByTestId, unmount } = await start('/vehicle')
    for (const init of [{ metaKey: true }, { ctrlKey: true }, { shiftKey: true }, { button: 1 }]) {
      expect(follow(container, '/team', init)).toBe(true)
      expect(location.pathname).toBe('/vehicle')
    }
    // the university's link: another site
    const ext = [...container.querySelectorAll<HTMLAnchorElement>('a')].find((a) => a.href.startsWith('https://www.calstatela.edu'))!
    let followed = true
    ext.addEventListener('click', (e) => { followed = !e.defaultPrevented; e.preventDefault() }) // (jsdom cannot leave)
    act(() => { ext.click() })
    expect(followed).toBe(true)
    // on the homepage, its own Back to top is its own (its stage navigation)
    follow(container, '/')
    await act(async () => {})
    expect(follow(getByTestId('home'), '#top')).toBe(true)
    expect(location.pathname).toBe('/')
    unmount()
  })

  it('shows the Not Found page for an unknown address reached with Back, and leaves it by its link', async () => {
    history.replaceState(null, '', '/nope')
    history.pushState(null, '', '/team')
    const { container, unmount } = render(<Root route={enterRoute()} />)
    await act(async () => {})
    history.back()
    await act(async () => { await new Promise((r) => window.addEventListener('popstate', r, { once: true })) })
    expect(container.querySelector('h1')?.textContent).toBe('Page not found.')
    follow(container, '/')
    expect(location.pathname).toBe('/')
    unmount()
  })

  it('opens an old homepage address from a detail page at the homepage (an alias becomes /)', async () => {
    const { container, unmount } = await start('/team')
    const a = document.createElement('a')
    a.href = '/realtime-water-test#competition'
    container.appendChild(a)
    act(() => { a.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })) })
    expect(location.pathname + location.hash).toBe('/#competition')
    unmount()
  })
})
