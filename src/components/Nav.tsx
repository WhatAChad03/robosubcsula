import { type Ref, useEffect, useState } from 'react'
import { NAV_LINKS, type PageId } from '../content/copy'

/**
 * The site's navbar, on every page: the wordmark (home) and the four detail pages, the current one marked
 * (aria-current, underlined). Below 760px the links fold into a menu, closed again by choosing a link. The links are
 * plain addresses: the app opens them in place (see ../routes).
 *
 * `current`: the detail page being shown (none on the homepage). `headerRef` and `className`: for the homepage's dive,
 * which sets the bar's colours itself with each frame. `heroTone`: on the static homepage, dark text while the sunlit
 * hero is under the bar.
 */
export function Nav({ current, headerRef, className, heroTone = true }: { current?: PageId; headerRef?: Ref<HTMLElement>; className?: string; heroTone?: boolean }) {
  const [open, setOpen] = useState(false)
  const [onLight, setOnLight] = useState(false)

  // Dark text while the sunlit hero is under the bar, light text once the page is under water.
  useEffect(() => {
    const hero = heroTone ? document.getElementById('top') : null
    if (!hero || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(([entry]) => setOnLight(entry.isIntersecting), { rootMargin: '-40px 0px -92% 0px' })
    io.observe(hero)
    return () => io.disconnect()
  }, [heroTone])

  const onLink = () => setOpen(false)

  return (
    <header ref={headerRef} className={['nav', className, open && 'nav--open', onLight && 'nav--on-light'].filter(Boolean).join(' ')}>
      <a className="nav__brand" href="/" aria-label="RoboSubLA home" onClick={onLink}>ROBOSUBLA</a>
      <button
        type="button"
        className="nav__toggle"
        aria-expanded={open}
        aria-controls="primary-links"
        onClick={() => setOpen((o) => !o)}
      >
        {open ? 'Close' : 'Menu'}
      </button>
      <nav aria-label="Primary">
        <ul className="nav__links" id="primary-links">
          {NAV_LINKS.map((l) => (
            <li key={l.href}>
              <a href={l.href} aria-current={l.id === current ? 'page' : undefined} onClick={onLink}>{l.label}</a>
            </li>
          ))}
        </ul>
      </nav>
    </header>
  )
}
