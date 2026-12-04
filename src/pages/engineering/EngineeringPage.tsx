import { useEffect, useRef } from 'react'
import { Img } from '../../components/Img'
import { Nav } from '../../components/Nav'
import { SiteFooter } from '../../components/SiteFooter'
import { CHAPTERS as HOME_CHAPTERS, PROGRAM } from '../../content/copy'
import { PAGES } from '../../content/pages'
import { REDUCED_MOTION, useMediaQuery } from '../../lib/useMediaQuery'
import { usePageMeta } from '../../lib/usePageMeta'
import { Chapters } from './Chapters'
import { CHAPTERS, ENGINEERING_MEDIA } from './engineering'
import { useNavBackdrop } from './navBackdrop'
import { Opening } from './Opening'
import './engineering.css'

/**
 * /engineering: how Wailord's disciplines each shape it and where their work meets.
 *
 * It opens on a pinned scene: the vehicle stays on screen while scrolling moves the camera around it, from the heading
 * to each discipline in turn (its parts lit, its words beside them), then hands over to the overview and lets the page
 * scroll on. Below, a chapter bar over four chapters, each told step by step beside a figure that stays in view and
 * changes with the step being read (Mechanical over the team's CAD design, Electrical over the workshop photo,
 * Software & autonomy as a conceptual loop), and Integration as a map to explore. Then Competition and the footer.
 *
 * Scrolling is never taken over: the opening is a tall track with the scene stuck to the screen inside it, so the
 * wheel, trackpad and touch move it both ways. With reduced motion the opening is a plain sequence of stills and
 * nothing moves; every word is in the page whatever the motion.
 *
 * The navbar is clear over the pinned opening, the water running up behind it; after that the navbar and the chapter
 * bar share one translucent backdrop (.ep-navback), light with navy text over the light Mechanical chapter and dark
 * with white text elsewhere (see navBackdrop.ts).
 */
export default function EngineeringPage() {
  const meta = PAGES.engineering.meta
  usePageMeta(meta.title, meta.description)
  const reduced = useMediaQuery(REDUCED_MOTION)
  const page = useRef<HTMLDivElement>(null)
  useNavBackdrop(page)
  // opened at a chapter's address (#mechanical ...): the page is drawn after the browser looked for the chapter, so go
  // to it now (unless this is a refresh, whose saved place the router has restored)
  useEffect(() => {
    const id = location.hash.slice(1)
    if (!CHAPTERS.some((c) => c.id === id) || typeof history.state?.y === 'number') return
    document.getElementById(id)?.scrollIntoView({ behavior: 'instant', block: 'start' })
  }, [])
  return (
    <div ref={page} className="ep-page" data-nav="clear" data-nav-tone="dark" {...(reduced ? {} : { 'data-motion': '' })}>
      <Nav current="engineering" heroTone={false} />
      <div className="ep-navback" aria-hidden="true" />
      <main className="ep-main">
        <Opening reduced={reduced} />
        <Chapters reduced={reduced} />
        <Next />
      </main>
      <SiteFooter />
    </div>
  )
}

function Next() {
  const competition = HOME_CHAPTERS.find((c) => c.id === 'competition')!
  const item = PROGRAM.items.find((i) => i.title === 'Competition')!
  return (
    <section className="ep-next" aria-labelledby="ep-next-title">
      <Img pic={ENGINEERING_MEDIA.water} className="ep-next__water" />
      <div className="ep-next__inner">
        <p className="eyebrow ep-next__label">Next <span aria-hidden="true">•</span> {competition.index} Competition</p>
        <h2 id="ep-next-title" className="ep-next__title">The mission</h2>
        <p className="ep-next__text">{item.body}</p>
        <a className="ep-next__link" href="/competition">{competition.cta.label} <span aria-hidden="true">→</span></a>
      </div>
    </section>
  )
}
