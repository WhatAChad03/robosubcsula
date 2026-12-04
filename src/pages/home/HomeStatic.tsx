import { useEffect, useLayoutEffect, useRef } from 'react'
import { Nav } from '../../components/Nav'
import { SiteFooter } from '../../components/SiteFooter'
import { LineHeading } from '../../components/LineHeading'
import { type Chapter, CHAPTERS, HERO } from '../../content/copy'
import { HOME_POSTER } from '../../content/media'
import { BeyondSection } from './BeyondSection'
import { endBoot } from './bootPoster'
import { ProgramSection } from './ProgramSection'
import { ctaDestination, installStageNavigation, type StageId } from './stageNav'
import './home.css'

/**
 * The homepage below 900px, and with reduced motion at any width: no WebGL, the poster, then the Hero and the
 * same four chapters as the desktop dive, in its order and from the same content (01 The vehicle, 02 Integration,
 * 03 Deep water, 04 The team), with their CTAs and the team's statistics. The navbar and the CTAs lead to the detail
 * pages; the wordmark, "Back to top" and a stage address (/#team) jump straight to their section (see ./stageNav).
 * Taking over from a failed dive, it opens at the stage its reader was at (startAt). After the Team section, the same "Beyond the waterline" and program index sections and footer as the dive's, as
 * ordinary stacked sections.
 */
export default function HomeStatic({ startAt = null }: { startAt?: StageId | null }) {
  const hero = useRef<HTMLElement>(null)
  // never the animated homepage's loading picture (index.html may have put it up before the page knew it would be this
  // one: no WebGL 2, or a failed dive); this page opens on its own poster, as it always has
  useLayoutEffect(() => endBoot(), [])
  useEffect(
    () =>
      installStageNavigation({
        // the top of the page for the Hero; a chapter's section just under the fixed navbar
        top: (id) => {
          const el = id === 'top' ? null : document.getElementById(id)
          if (!el) return 0
          const bar = document.querySelector('.nav')?.getBoundingClientRect().height ?? 0
          return Math.max(0, el.getBoundingClientRect().top + window.scrollY - bar + 24)
        },
        target: (id) => (id === 'top' ? hero.current : document.getElementById(id)),
        initial: startAt,
      }),
    [],
  )
  return (
    <div className="journey-page journey-page--static rw-static">
      <Nav />
      <main>
        <div id="top" className="journey-static__poster">
          <img src={HOME_POSTER.src} alt="" width={HOME_POSTER.w} height={HOME_POSTER.h} />
        </div>
        <section ref={hero} className="journey-static__section rw-static__hero" tabIndex={-1} aria-labelledby="hero-title">
          <div className="story__copy hero__copy">
            <p className="eyebrow">{HERO.eyebrow}</p>
            <LineHeading as="h1" id="hero-title" className="hero__title" lines={HERO.title} />
            <p className="hero__body">{HERO.body}</p>
            <div className="hero__actions">
              <a className="btn" href={HERO.primary.href}>{HERO.primary.label}</a>
              <a className="link-arrow" href={HERO.secondary.href}>
                {HERO.secondary.label} <span aria-hidden="true">→</span>
              </a>
            </div>
          </div>
        </section>
        {CHAPTERS.map((c) => <ChapterSection key={c.id} chapter={c} />)}
        <BeyondSection />
        <ProgramSection />
      </main>
      <SiteFooter />
    </div>
  )
}

function ChapterSection({ chapter: c }: { chapter: Chapter }) {
  const titleId = `rw-static-${c.id}-title`
  const cta = ctaDestination(c)
  return (
    <section id={c.id} className="journey-static__section" tabIndex={-1} aria-labelledby={titleId}>
      <div className="story__copy chapter__copy">
        <p className="eyebrow">
          <span className="eyebrow__index">{c.index}</span>
          <span aria-hidden="true"> • </span>
          {c.kicker}
        </p>
        <h2 id={titleId} className="chapter__title" aria-label={c.title.join(' ')}>
          {c.title.map((line) => (
            <span key={line} className="reveal__line" aria-hidden="true">{line}</span>
          ))}
        </h2>
        <p className="chapter__body">{c.body}</p>
        {c.stats && (
          <dl className="rw-figures">
            {c.stats.map((s) => (
              <div key={s.label} className="rw-figure">
                <dt className="rw-figure__label">{s.label}</dt>
                <dd className="rw-figure__value">{s.value}</dd>
              </div>
            ))}
          </dl>
        )}
        {cta && (
          <a className="link-arrow" href={cta.href}>
            {cta.label} <span aria-hidden="true">→</span>
          </a>
        )}
      </div>
    </section>
  )
}
