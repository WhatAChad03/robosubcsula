import type { CSSProperties } from 'react'
import { Img } from '../../components/Img'
import { Nav } from '../../components/Nav'
import { SiteFooter } from '../../components/SiteFooter'
import { NAV_LINKS } from '../../content/copy'
import { type DetailPageId, nextPage, type PageSection, PAGES } from '../../content/pages'
import { usePageMeta } from '../../lib/usePageMeta'
import './detail.css'

/**
 * The shared detail page layout (/competition, /team; Vehicle and Engineering have their own): an ordinary document
 * page (no WebGL, nothing pinned or moving), in the homepage's deep-water navy. The page's heading set across the screen with
 * the vehicle over it (a render of its own model, see ../content/media), then its sections, each laid out for what it
 * holds (see Layout), then a way on to the next page and the site's footer. Its heading takes focus when the page is
 * opened from another (see ../routes).
 */
export default function DetailPage({ id }: { id: DetailPageId }) {
  const page = PAGES[id]
  const next = nextPage(id)
  usePageMeta(page.meta.title, page.meta.description)
  // the heading's size follows its longest line, so a one-word name runs large and a two-line phrase still fits
  const longest = Math.max(...page.title.map((l) => l.length))
  return (
    <div className="dp-page" data-page={id}>
      <Nav current={id} heroTone={false} />
      <main className="dp-main">
        <header className="dp-hero" data-lines={page.title.length} style={{ '--dp-chars': Math.max(longest, 6) } as CSSProperties}>
          <div className="dp-hero__meta">
            <p className="eyebrow dp-hero__label">
              <span className="dp-hero__index">{page.index}</span>
              <span aria-hidden="true"> • </span>
              {page.label}
            </p>
            <p className="dp-hero__count" aria-hidden="true">{page.index} / {String(NAV_LINKS.length).padStart(2, '0')}</p>
          </div>
          <h1 className="dp-hero__title" tabIndex={-1} data-route-focus="">
            {page.title.map((line, i) => (
              <span key={line} className="dp-hero__line">{i > 0 && ' '}{line}</span>
            ))}
          </h1>
          <figure className="dp-hero__figure">
            <Img pic={page.heroMedia} eager />
          </figure>
          <div className="dp-hero__foot">
            <p className="dp-hero__lead">{page.lead}</p>
          </div>
        </header>
        {page.sections.map((s, i) => <Section key={s.id} section={s} number={i + 1} pageId={id} />)}
        <nav className="dp-next" aria-label="Next page">
          <a className="dp-next__link" href={`/${next.id}`} style={{ '--dp-chars': next.label.length + 2 } as CSSProperties}>
            <span className="eyebrow dp-next__label">Next <span aria-hidden="true">•</span> {next.index}</span>
            <span className="dp-next__name">{next.label} <span aria-hidden="true">→</span></span>
          </a>
          <img className="dp-next__picture" src={next.heroMedia.src} alt="" width={next.heroMedia.w} height={next.heroMedia.h} loading="lazy" decoding="async" />
        </nav>
      </main>
      <SiteFooter />
    </div>
  )
}

function Figures({ figures }: { figures: NonNullable<PageSection['figures']> }) {
  return (
    <dl className="dp-figures">
      {figures.map((f) => (
        <div key={f.label} className="dp-figure">
          <dt className="dp-figure__label">{f.label}</dt>
          <dd className="dp-figure__value">{f.value}</dd>
        </div>
      ))}
    </dl>
  )
}

function Section({ section: s, number, pageId }: { section: PageSection; number: number; pageId: DetailPageId }) {
  const titleId = `dp-${pageId}-${s.id}`
  const layout = s.layout ?? 'text'
  return (
    <section className="dp-section" data-layout={layout} aria-labelledby={titleId}>
      <div className="dp-section__head">
        <span className="dp-section__number" aria-hidden="true">{String(number).padStart(2, '0')}</span>
        <h2 id={titleId} className="dp-section__title">{s.title}</h2>
      </div>
      <div className="dp-section__body">
        {s.text?.map((t) => <p key={t} className="dp-section__text">{t}</p>)}
        {s.figures && <Figures figures={s.figures} />}
        {s.link && (
          <a className="link-arrow dp-section__link" href={s.link.href}>
            {s.link.label} <span aria-hidden="true">→</span>
          </a>
        )}
      </div>
      {s.media && (
        <figure className="dp-section__figure">
          <Img pic={s.media} />
        </figure>
      )}
    </section>
  )
}
