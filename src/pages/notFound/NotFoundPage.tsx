import { useEffect } from 'react'
import './notFound.css'

const TITLE = 'Page not found — RoboSubLA'

/**
 * Any address that is not the homepage: the site's navy and type, the brand and one way back. Titled as such and kept
 * out of search results (the host answers every path with the app, so the status alone cannot say so).
 */
export default function NotFoundPage() {
  useEffect(() => {
    const before = document.title
    document.title = TITLE
    const robots = document.createElement('meta')
    robots.name = 'robots'
    robots.content = 'noindex'
    document.head.append(robots)
    return () => {
      robots.remove()
      document.title = before
    }
  }, [])
  return (
    <div className="nf-page">
      <header className="nav nf-nav">
        <a className="nav__brand" href="/" aria-label="RoboSubLA home">ROBOSUBLA</a>
      </header>
      <main className="nf-main">
        <p className="eyebrow">Error 404</p>
        <h1 className="nf-title">Page not found.</h1>
        <p className="nf-body">The page you’re looking for doesn’t exist or has moved.</p>
        <a className="btn nf-home" href="/">Back to the homepage</a>
      </main>
    </div>
  )
}
