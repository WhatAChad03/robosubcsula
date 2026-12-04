import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from 'react'
import { Img } from '../../components/Img'
import type { Media } from '../../content/media'
import { useMediaQuery } from '../../lib/useMediaQuery'
import { CHAPTERS, type ChapterId, ENGINEERING_MEDIA, LOOP, MECHANICAL, NARROW, PHOTO_NOTES } from './engineering'
import { ChapterHead } from './ChapterHead'
import { Integration } from './Integration'

/** The chapter bar and the chapters it leads to (the bar stays under the navbar while they are on screen). */
export function Chapters({ reduced }: { reduced: boolean }) {
  const [active, setActive] = useState<ChapterId | null>(null)
  const bar = useRef<HTMLOListElement>(null)
  const root = useRef<HTMLDivElement>(null)

  // the chapter being read: the one across a line just under the bars (none above the first, or below the last)
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return
    const visible = new Set<string>()
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        const id = (e.target as HTMLElement).id
        if (e.isIntersecting) visible.add(id)
        else visible.delete(id)
      }
      setActive((CHAPTERS.find((c) => visible.has(c.id))?.id ?? null) as ChapterId | null)
    }, { rootMargin: '-35% 0px -60% 0px' })
    for (const c of CHAPTERS) {
      const el = document.getElementById(c.id)
      if (el) io.observe(el)
    }
    return () => io.disconnect()
  }, [])

  // each chapter's number, title and words come in, in turn, as the chapter arrives (once; never with reduced motion)
  useEffect(() => {
    const el = root.current
    if (reduced || !el || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) { e.target.setAttribute('data-in', ''); io.unobserve(e.target) }
    }, { rootMargin: '0px 0px -12% 0px' })
    el.querySelectorAll('[data-reveal]').forEach((n) => io.observe(n))
    return () => io.disconnect()
  }, [reduced])

  // on narrow screens the bar scrolls sideways: keep the marked link in it (never moving the page itself)
  useEffect(() => {
    const list = bar.current
    if (!list || list.scrollWidth <= list.clientWidth) return
    const smooth = reduced ? 'auto' : 'smooth'
    const a = active && list.querySelector<HTMLElement>(`a[href="#${active}"]`)
    if (!a) { list.scrollTo({ left: 0, behavior: smooth }); return }
    const left = a.offsetLeft - list.offsetLeft - 16
    if (left < list.scrollLeft || a.offsetLeft - list.offsetLeft + a.offsetWidth > list.scrollLeft + list.clientWidth) {
      list.scrollTo({ left, behavior: smooth })
    }
  }, [active, reduced])

  return (
    <div className="ep-chapters" ref={root}>
      <nav className="ep-bar" aria-label="Chapters">
        <ol className="ep-bar__list" ref={bar}>
          {CHAPTERS.map((c) => (
            <li key={c.id}>
              <a href={`#${c.id}`} aria-current={active === c.id ? 'true' : undefined}>
                <span className="ep-bar__n">{c.n}</span>
                <span className="ep-bar__label">{c.label}</span>
              </a>
            </li>
          ))}
        </ol>
      </nav>
      <Mechanical />
      <Electrical />
      <Software />
      <Integration />
    </div>
  )
}

/**
 * Hotspots (the Mechanical points, the Electrical callouts) are placed as fractions of their picture: left and top, 0
 * to 1, in engineering.ts. They stay on their parts at any width because the picture's box is given its image's own
 * proportions (from the image's w and h there), so the image fills it exactly, never cropped. Replacing a photo: update
 * its w and h, then check each hotspot's fractions against the new picture.
 */
const hotspotBox = (pic: Media) => ({ ['--ep-ratio' as string]: pic.w / pic.h }) as CSSProperties

/**
 * A chapter told step by step: its figure stays in view while the steps beside it scroll past, and shows the step
 * crossing the middle of the screen. Every step is always in the page (the figure only follows them).
 */
function Steps({ figure, steps, chapter, className }: { figure: (active: number) => ReactNode; steps: readonly { name: string; text: string }[]; chapter: number; className?: string }) {
  const [active, setActive] = useState(0)
  const list = useRef<HTMLOListElement>(null)
  // the reading line: mid-screen beside the figure; on narrow screens lower, under the figure held at the top
  const narrow = useMediaQuery(NARROW)
  useEffect(() => {
    const items = list.current ? [...list.current.children] : []
    if (!items.length || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) setActive(items.indexOf(e.target))
    }, { rootMargin: narrow ? '-66% 0px -33% 0px' : '-48% 0px -48% 0px' })
    items.forEach((i) => io.observe(i))
    return () => io.disconnect()
  }, [narrow])
  return (
    <div className={['ep-steps', className].filter(Boolean).join(' ')}>
      <div className="ep-steps__figure">{figure(active)}</div>
      <ol className="ep-steps__list" ref={list}>
        {steps.map((s, i) => (
          <li key={s.name} className="ep-step" {...(i === active ? { 'data-active': '' } : {})}>
            <span className="ep-sub" aria-hidden="true">{chapter}.{i + 1}</span>
            <h3>{s.name}</h3>
            <p>{s.text}</p>
          </li>
        ))}
      </ol>
    </div>
  )
}

function Mechanical() {
  const build = MECHANICAL.length - 1
  return (
    <section id="mechanical" data-chapter="" className="ep-chapter ep-mech" aria-labelledby="ep-mechanical-title">
      <ChapterHead id="mechanical" title="The structure everything mounts to">
        <p>
          Mechanical design sets the vehicle’s shape: the frame, the pressure housings it holds and where each thruster
          mounts. The electrical and software work fits inside those decisions.
        </p>
      </ChapterHead>
      <Steps
        chapter={1}
        steps={MECHANICAL}
        figure={(active) => (
          <figure className="ep-figure ep-mech__figure" data-step={active} {...(active === build ? { 'data-build': '' } : {})}>
            <div className="ep-mech__plate" style={hotspotBox(ENGINEERING_MEDIA.cad)}>
              <Img pic={ENGINEERING_MEDIA.cad} className="ep-mech__cad" />
              <Img pic={ENGINEERING_MEDIA.workshop} className="ep-mech__photo" />
              <div className="ep-mech__points" aria-hidden="true">
                {MECHANICAL.map((m, k) => m.points.map(([x, y], j) => (
                  <span key={`${k}-${j}`} className="ep-mech__point" {...(k === active ? { 'data-on': '' } : {})} style={{ left: `${x * 100}%`, top: `${y * 100}%`, transitionDelay: `${j * 50}ms` }} />
                )))}
              </div>
            </div>
            <figcaption className="ep-swap">
              <span {...(active !== build ? { 'data-active': '' } : {})}><span className="ep-fig">Fig. 1.1</span> The team’s CAD design of Wailord{active < build ? `: ${MECHANICAL[active].name.toLowerCase()}` : ''}.</span>
              <span {...(active === build ? { 'data-active': '' } : {})}><span className="ep-fig">Fig. 1.2</span> The built vehicle in the team’s workshop.</span>
            </figcaption>
          </figure>
        )}
      />
    </section>
  )
}

function Electrical() {
  return (
    <section id="electrical" data-chapter="" className="ep-chapter ep-elec" aria-labelledby="ep-electrical-title">
      <ChapterHead id="electrical" title="Power and signals, kept dry">
        <p>
          The electronics sit inside the large clear housing. Cables leave through connectors in its end cap and run along
          the rails to the thrusters.
        </p>
      </ChapterHead>
      <Steps
        chapter={2}
        className="ep-steps--right"
        steps={PHOTO_NOTES.map((n) => ({ name: n.label, text: n.text }))}
        figure={(active) => {
          const n = PHOTO_NOTES[active]
          return (
            <figure className="ep-figure ep-elec__figure">
              <div className="ep-elec__picture" style={hotspotBox(ENGINEERING_MEDIA.workshop)}>
                {/* (going close scales the photo and its callouts together, around the callout, so they stay on it) */}
                <div
                  className="ep-elec__zoom"
                  style={{ transformOrigin: `${n.at[0] * 100}% ${n.at[1] * 100}%`, ['--z' as string]: n.zoom }}
                >
                  <Img pic={ENGINEERING_MEDIA.workshop} />
                  <div className="ep-elec__marks" aria-hidden="true">
                    {PHOTO_NOTES.map((m, k) => (
                      <span key={m.n} className="ep-elec__mark" {...(k === active ? { 'data-on': '' } : {})} style={{ left: `${m.at[0] * 100}%`, top: `${m.at[1] * 100}%` }}>{m.n}</span>
                    ))}
                  </div>
                </div>
              </div>
              <figcaption>
                <span className="ep-fig">Fig. 2.{active + 1}</span> Wailord in the team’s workshop: {n.label.toLowerCase()}.
              </figcaption>
            </figure>
          )
        }}
      />
    </section>
  )
}

function Software() {
  return (
    <section id="software" data-chapter="" className="ep-chapter ep-soft" aria-labelledby="ep-software-title">
      <ChapterHead id="software" title="From what it sees to how it moves">
        <p>
          With no one at the controls, the vehicle’s software does the deciding. The team’s work covers controls, autonomy
          and computer vision, and each hands on to the next.
        </p>
      </ChapterHead>
      <Steps
        chapter={3}
        steps={LOOP.map((l) => ({ name: l.name, text: l.more }))}
        figure={(active) => (
          <figure className="ep-figure ep-soft__figure">
            <div className="ep-loop" data-step={active}>
              <ol className="ep-loop__steps">
                {LOOP.map((s, k) => (
                  <li
                    key={s.name}
                    className="ep-loop__step"
                    {...(s.name === 'Thrusters' ? { 'data-kind': 'hardware' } : {})}
                    {...(k === active ? { 'data-on': '' } : {})}
                    {...(k < active ? { 'data-done': '' } : {})}
                  >
                    <span className="ep-loop__name">{s.name}</span>
                    <span className="ep-loop__text">{s.text}</span>
                  </li>
                ))}
              </ol>
              <p className="ep-loop__back" {...(active === LOOP.length - 1 ? { 'data-on': '' } : {})}><span>Then again, as the view changes</span></p>
            </div>
            <figcaption>
              <span className="ep-fig">Fig. 3.1</span> Conceptual: how the roles the software covers hand off to each other,
              not the structure of the team’s code. Its commands reach the thrusters through the electronics.
            </figcaption>
          </figure>
        )}
      />
    </section>
  )
}
