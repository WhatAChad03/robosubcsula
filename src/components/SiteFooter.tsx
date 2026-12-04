import { FOOTER } from '../content/copy'
import './SiteFooter.css'

/**
 * Every page's ending, on the site's navy (on the homepage, after the program index): the wordmark and the line, the
 * site's pages (as in the navbar) and the university's, the copyright, then the oversized wordmark. "Back to top" goes
 * to the top of the page it is on.
 */
export function SiteFooter() {
  return (
    <footer className="rw-footer">
      <div className="rw-footer__inner">
        <div className="rw-footer__brand">
          <p className="rw-footer__name">ROBOSUBLA</p>
          <p className="rw-footer__line">{FOOTER.line}</p>
        </div>
        <nav className="rw-footer__nav" aria-label="Footer">
          <ul className="rw-footer__links">
            {FOOTER.links.map((l) => (
              <li key={l.href}><a href={l.href}>{l.label}</a></li>
            ))}
          </ul>
          <ul className="rw-footer__links">
            <li><a href={FOOTER.top.href}>{FOOTER.top.label}</a></li>
            <li>
              <a href={FOOTER.university.href}>
                {FOOTER.university.label} <span aria-hidden="true">↗</span>
              </a>
            </li>
          </ul>
        </nav>
        <p className="rw-footer__copyright">{FOOTER.copyright}</p>
      </div>
      <p className="rw-footer__wordmark" aria-hidden="true">ROBOSUBLA</p>
    </footer>
  )
}
