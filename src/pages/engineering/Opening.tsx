import { useEffect, useRef } from 'react'
import { BEYOND, CHAPTERS as HOME_CHAPTERS } from '../../content/copy'
import { PAGES } from '../../content/pages'
import { useMediaQuery } from '../../lib/useMediaQuery'
import { BEATS, ENGINEERING_MEDIA, frameSrc, NARROW, SEQUENCE } from './engineering'
import { openingState } from './timeline'

/**
 * The pinned opening: a tall track (engineering.css, .ep-open) with the scene stuck to the screen inside it. The
 * scroll position through the track is turned into the scene's state by openingState() (timeline.ts, where the
 * timings live), and applied here once per animation frame: the rendered camera move (frames drawn on a canvas), the
 * words coming in and out, the highlights (pre-rendered overlays of each discipline's parts, drawn for its held view),
 * the chapter mark on the rail, and the water rising and darkening behind.
 *
 * Only transforms and opacity change while scrolling. With reduced motion none of this runs: the same markup is laid out
 * as a plain sequence of stills (.ep-open[data-static]).
 */
/** Fade an element to `amount` (0-1); fully faded out, it is hidden too, so screen readers and the keyboard skip it. */
function show(el: HTMLElement, amount: number) {
  el.style.opacity = String(amount)
  el.style.visibility = amount > 0 ? 'visible' : 'hidden'
}

export function Opening({ reduced }: { reduced: boolean }) {
  const narrow = useMediaQuery(NARROW)
  const track = useRef<HTMLElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [first, second] = BEYOND.title
  const [w, h] = SEQUENCE.size

  useEffect(() => {
    const el = track.current
    const cv = canvas.current
    if (reduced || !el || !cv) return
    const q = <T extends Element>(s: string) => [...el.querySelectorAll<T>(s)]
    const stage = el.querySelector<HTMLElement>('.ep-open__stage')!
    const vehicle = el.querySelector<HTMLElement>('.ep-open__vehicle')!
    const water = el.querySelector<HTMLElement>('.ep-open__water')!
    const shade = el.querySelector<HTMLElement>('.ep-open__shade')!
    const intro = q<HTMLElement>('.ep-open__intro')
    const beats = q<HTMLElement>('.ep-beat')
    const lits = q<HTMLElement>('.ep-open__lit')
    const release = el.querySelector<HTMLElement>('.ep-open__release')!
    const rail = el.querySelector<HTMLElement>('.ep-open__rail')!
    const marks = q<HTMLElement>('.ep-open__rail li')
    const video = el.querySelector('video')

    // the frames: the four held views first, then the moves (every other frame on narrow screens)
    const stride = narrow ? 2 : 1
    const frames: (HTMLImageElement | null)[] = Array(SEQUENCE.frames).fill(null)
    const holds = [0, 1, 2, 3].map((k) => k * SEQUENCE.framesPerMove)
    const order = [...holds, ...Array.from({ length: SEQUENCE.frames }, (_, i) => i).filter((i) => !holds.includes(i) && i % stride === 0)]
    let cancelled = false
    let drawn = -1
    let raf = 0
    const loadNext = async () => {
      while (!cancelled && order.length) {
        const i = order.shift()!
        const im = new Image()
        im.src = frameSrc(i)
        try { await im.decode() } catch { continue }
        if (cancelled) return
        frames[i] = im
        if (holds.includes(i) || i === Math.round(target)) request()
      }
    }
    // (three at a time)
    for (let k = 0; k < 3; k++) loadNext()

    let target = 0
    let ctx: CanvasRenderingContext2D | null = null
    const size = () => {
      const r = cv.getBoundingClientRect()
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      cv.width = Math.min(w, Math.round(r.width * dpr))
      cv.height = Math.round((cv.width * h) / w)
      drawn = -1
    }
    const draw = (want: number) => {
      // the nearest frame loaded so far
      let best = -1
      for (let d = 0; d < SEQUENCE.frames; d++) {
        if (frames[want - d]) { best = want - d; break }
        if (frames[want + d]) { best = want + d; break }
      }
      if (best < 0 || best === drawn) return
      ctx ??= cv.getContext('2d')
      if (!ctx) return
      ctx.clearRect(0, 0, cv.width, cv.height)
      ctx.drawImage(frames[best]!, 0, 0, cv.width, cv.height)
      drawn = best
      vehicle.dataset.ready = ''
    }
    const update = () => {
      raf = 0
      const r = el.getBoundingClientRect()
      const run = r.height - window.innerHeight
      const s = openingState(run > 0 ? -r.top / run : 0, narrow)
      target = s.frame
      draw(Math.round(s.frame))
      intro.forEach((e) => show(e, s.intro))
      beats.forEach((e, k) => {
        show(e, s.beats[k].shown)
        e.style.transform = `translate3d(0, ${s.beats[k].rise.toFixed(1)}px, 0)`
      })
      lits.forEach((e, k) => { e.style.opacity = String(s.lit[k]) })
      // (the rest of the vehicle steps back while a discipline's parts are lit)
      cv.style.opacity = String(1 - 0.5 * Math.max(...s.lit))
      show(rail, (1 - s.intro) * (1 - s.release))
      show(release, s.release)
      release.style.transform = `translate3d(0, ${((1 - s.release) * 40).toFixed(1)}px, 0)`
      const v = s.vehicle
      vehicle.style.transform = `translate3d(${(v.x * stage.clientWidth).toFixed(1)}px, ${(v.y * stage.clientHeight).toFixed(1)}px, 0) scale(${v.scale.toFixed(4)})`
      water.style.transform = `translate3d(0, ${(-s.water.rise * 100).toFixed(2)}%, 0)`
      shade.style.opacity = String(s.water.dark)
      marks.forEach((m, k) => m.toggleAttribute('data-on', s.active === k))
    }
    const request = () => { if (!raf) raf = requestAnimationFrame(update) }
    size()
    update()
    const onResize = () => { size(); request() }
    window.addEventListener('scroll', request, { passive: true })
    window.addEventListener('resize', onResize)
    // the water moves only while the opening is on screen
    const io = typeof IntersectionObserver === 'undefined' || !video ? null : new IntersectionObserver(([e]) => {
      if (e.isIntersecting) video.play().catch(() => {})
      else video.pause()
    })
    io?.observe(el)
    return () => {
      cancelled = true
      cancelAnimationFrame(raf)
      window.removeEventListener('scroll', request)
      window.removeEventListener('resize', onResize)
      io?.disconnect()
    }
  }, [reduced, narrow, w, h])

  const still = (k: number) => frameSrc(k * SEQUENCE.framesPerMove)
  return (
    <section ref={track} className="ep-open" aria-labelledby="ep-open-title" {...(reduced ? { 'data-static': '' } : {})}>
      <div className="ep-open__stage">
        <div className="ep-open__back" aria-hidden="true">
          {reduced ? (
            <img className="ep-open__water" src={ENGINEERING_MEDIA.waterPoster.src} alt="" width={ENGINEERING_MEDIA.waterPoster.w} height={ENGINEERING_MEDIA.waterPoster.h} />
          ) : (
            <video className="ep-open__water" autoPlay muted loop playsInline preload="auto" poster={ENGINEERING_MEDIA.waterPoster.src} tabIndex={-1}>
              <source src="/media/engineering/deep-loop.webm" type="video/webm" />
              <source src="/media/engineering/deep-loop.mp4" type="video/mp4" />
            </video>
          )}
          <div className="ep-open__shade" />
        </div>

        <div className="ep-open__vehicle">
          {/* the first view, until the frames are drawn (and the picture if they never are) */}
          <img
            className="ep-open__poster"
            src={frameSrc(0)}
            alt="Wailord seen from behind: light-grey bulkheads, clear pressure housings and black thrusters with blue propellers."
            width={w}
            height={h}
            loading="eager"
            fetchPriority="high"
            decoding="async"
          />
          {!reduced && <canvas ref={canvas} className="ep-open__canvas" aria-hidden="true" />}
          {!reduced && BEATS.map((b) => (
            <img key={b.id} className="ep-open__lit" src={`${SEQUENCE.path}/lit-${b.id}.webp`} alt="" width={w} height={h} loading="lazy" decoding="async" />
          ))}
        </div>

        <div className="ep-open__intro ep-open__intro--top">
          <p className="eyebrow ep-open__label"><span className="ep-open__index">{PAGES.engineering.index}</span><span aria-hidden="true"> • </span>Engineering</p>
          <h1 id="ep-open-title" className="ep-open__title" tabIndex={-1} data-route-focus="">
            <span className="ep-open__line">{first}</span> <span className="ep-open__line ep-open__line--2">{second}</span>
          </h1>
        </div>
        <div className="ep-open__intro ep-open__intro--foot">
          <p className="ep-open__lead">{HOME_CHAPTERS.find((c) => c.id === 'engineering')!.body}</p>
        </div>
        <p className="ep-open__intro ep-open__cue" aria-hidden="true">Scroll <span>↓</span></p>

        <ol className="ep-open__beats">
          {BEATS.map((b, k) => (
            <li key={b.id} className="ep-beat" data-beat={b.id}>
              {reduced && (
                <figure className="ep-beat__still">
                  <img src={still(k + 1)} alt={`Wailord, with the parts ${b.label.toLowerCase()} work shapes lit.`} width={w} height={h} loading="lazy" decoding="async" />
                  <img src={`${SEQUENCE.path}/lit-${b.id}.webp`} alt="" width={w} height={h} loading="lazy" decoding="async" />
                </figure>
              )}
              <p className="ep-beat__n" aria-hidden="true">{b.n}</p>
              <p className="ep-beat__label"><span className="visually-hidden">{b.n} </span>{b.label}</p>
              <p className="ep-beat__title">{b.title}</p>
              <p className="ep-beat__text">{b.text}</p>
              <p className="ep-beat__lit"><i aria-hidden="true" />{b.lit}</p>
            </li>
          ))}
        </ol>

        <div className="ep-open__release">
          <p className="ep-open__release-label">Three disciplines, one vehicle</p>
          <p className="ep-open__release-text">{BEYOND.body}</p>
        </div>

        <ol className="ep-open__rail" aria-hidden="true">
          {BEATS.map((b) => <li key={b.id}><span>{b.n}</span> {b.label}</li>)}
        </ol>
        <p className="ep-open__note">A 3D visualization of Wailord; some colours and details differ from the built vehicle.</p>
      </div>
    </section>
  )
}
