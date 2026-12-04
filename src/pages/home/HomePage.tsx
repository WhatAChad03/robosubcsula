import { Fragment, type ReactNode, type Ref, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Nav } from '../../components/Nav'
import { SiteFooter } from '../../components/SiteFooter'
import { REDUCED_MOTION, useMediaQuery } from '../../lib/useMediaQuery'
import { STAGES } from './scene/poses'
import { BEYOND_HOLD_VH, beyondReveal, coverLook, coverProgress, mixRgb, navBacking, navOverDark, navToSection } from './beyond'
import { BeyondSection } from './BeyondSection'
import { afterFade, bootMode, bootView, dropBootCopy, endBoot, goLive, showBoot, startBoot } from './bootPoster'
import { HERO_COPY, heroFade, NAV_INK, NAV_WHITE, navTone } from './heroCopy'
import { ProgramSection } from './ProgramSection'
import { CHAPTERS, HERO, type Chapter } from '../../content/copy'
import {
  DEEP_WATER_COPY, DEEP_WATER_WORDS, deepWaterReveal, INTEGRATION_COPY, INTEGRATION_WORDS, integrationReveal, type Reveal, stageCopyFade,
  TEAM_COPY, TEAM_WORDS, teamReveal, VEHICLE_COPY, VEHICLE_WINDOW,
} from './stageCopy'
import { rawScroll } from './scene/dive'
import { ctaDestination, installStageNavigation, STAGE_IDS, type StageId } from './stageNav'
import HomeStatic from './HomeStatic'
import { WaterScene } from './scene/waterScene'
import { supportsWebGL2 } from './scene/webglSupport'
import './home.css'

const STATS_MS = 250
/** the program index's (and the footer's) navy, for the navbar's backing over them (--navy-950) */
const NAV_NAVY = 'rgb(3, 10, 24)'
/** how long the page may be in view without the scene's first frame before the static page takes over */
const FIRST_FRAME_LIMIT_MS = 30000
/** while the scene loads, the navbar's colour by the raw scroll: navy over the sunlit Hero, white once under water */
const NAV_DRY_UNTIL = 0.125

/**
 * The homepage: the real-time dive, on desktop with WebGL 2. Below 900px, with reduced motion at any width, without
 * WebGL 2, and whenever the dive fails (scene, shaders, model, GPU context, or no first frame in time), the static
 * page instead: the poster and the same chapters as ordinary content (no WebGL), opened at the reader's stage. While
 * the dive loads, its own loading picture (the live Hero, see ./bootPoster) covers the hidden canvas.
 */
export default function HomePage() {
  const desktop = useMediaQuery('(min-width: 900px)')
  const reduced = useMediaQuery(REDUCED_MOTION)
  // asked once, and only when the dive could be shown (the probe creates a context)
  const webgl = useRef<boolean | null>(null)
  if (desktop && !reduced && webgl.current === null) webgl.current = supportsWebGL2()
  // where the reader was when the dive failed (null: it has not)
  const [failedAt, setFailedAt] = useState<StageId | null>(null)
  return desktop && !reduced && webgl.current && failedAt === null ? <WaterProof onFail={setFailedAt} /> : <HomeStatic startAt={failedAt} />
}

/** Each stage's accessible name: what its copy says it is (the Hero's headline, then each chapter's number and name). */
const STAGE_LABELS = [HERO.title.join(' '), ...CHAPTERS.map((c) => `${c.index} ${c.kicker}`)]

/** The review diagnostics (statistics, progress readout, text-safe boxes) show only with ?debug=1 in the address. */
function debugOn() {
  return new URLSearchParams(window.location.search).get('debug') === '1'
}

/** The stage the window is showing: the last whose top is above the middle of the screen. */
function currentStage(): StageId {
  const mid = window.scrollY + window.innerHeight / 2
  let at: StageId = 'top'
  for (const id of STAGE_IDS) {
    const el = document.getElementById(id)
    if (el && el.getBoundingClientRect().top + window.scrollY <= mid) at = id
  }
  return at
}

function WaterProof({ onFail }: { onFail: (at: StageId) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const stats = useRef<HTMLPreElement>(null)
  const lamp = useRef<HTMLPreElement>(null)
  const hero = useRef<HTMLDivElement>(null)
  const vehicle = useRef<HTMLDivElement>(null)
  const integration = useRef<HTMLDivElement>(null)
  const deepWater = useRef<HTMLDivElement>(null)
  const team = useRef<HTMLDivElement>(null)
  const nav = useRef<HTMLElement>(null)
  const page = useRef<HTMLDivElement>(null)
  const depth = useRef<HTMLDivElement>(null)
  const beyond = useRef<HTMLElement>(null)
  const program = useRef<HTMLElement>(null)
  const [debug] = useState(debugOn)
  // the Hero copy's look in the first frame, before the loading view sets it for the scroll: shown where the page opens
  // at the Hero, hidden where it opens past it (a stage address, a saved place), the rule index.html uses for its own
  const [atHero] = useState(() => bootMode(location.hash, history.state) === 'poster')

  // the loading picture (see ./bootPoster) stays over the hidden canvas until the scene's first complete frame is on
  // screen, then fades away over it; index.html has already put it up on a load (from the first paint), and a link from
  // another page puts it up here, before this page is first painted. index.html's first-paint copy of the Hero copy and
  // the navbar goes in this same commit, so the frame that first paints this page's own has them in its place
  useLayoutEffect(() => {
    dropBootCopy()
    startBoot(bootMode(location.hash, history.state))
    return () => endBoot()
  }, [])

  useEffect(() => {
    // the wordmark and "Back to top" go to the Hero's place in the scroll, and a stage URL (/#team) or a return to the
    // page (Back) loads at its place: set before the scene reads the scroll for its first frame, so it starts there
    // rather than travelling to it (the navbar and the CTAs lead to the detail pages, see ../routes)
    const uninstallNav = installStageNavigation({
      top: (id) => (document.getElementById(id)?.getBoundingClientRect().top ?? 0) + window.scrollY,
      target: (id) => document.getElementById(id),
    })
    let alive = true
    // the dive cannot go on: hand over to the static page, at the reader's stage (this canvas and poster go with it)
    const fail = (reason: string, error?: unknown) => {
      if (!alive) return
      alive = false
      console.error(`Realtime scene unavailable (${reason}); showing the static page instead.`, error)
      onFail(currentStage())
    }
    let scene: WaterScene
    try {
      scene = new WaterScene(canvas.current!)
    } catch (e) {
      fail('create', e)
      return () => uninstallNav()
    }
    scene.onFailure(fail)
    let cancelFade = () => {}
    let firstFrame = false
    // the first complete frame is on screen: the canvas shows under the picture, the picture fades, and only once it is
    // gone does the scene start moving (until then canvas and picture are the same still)
    scene.onFirstFrame(() => {
      if (!alive) return
      firstFrame = true
      goLive()
      cancelFade = afterFade(() => {
        if (!alive) return
        endBoot()
        scene.startMotion()
      })
    })
    // the loading poster never stays up for good: no first frame after FIRST_FRAME_LIMIT_MS in view (a background tab
    // draws nothing, so that time does not count), and the static page takes over
    let waited = 0
    const watchdog = window.setInterval(() => {
      if (firstFrame) return window.clearInterval(watchdog)
      if (!document.hidden && (waited += 1000) >= FIRST_FRAME_LIMIT_MS) fail('timeout', new Error(`no first frame in ${FIRST_FRAME_LIMIT_MS / 1000} s`))
    }, 1000)
    // a copy layer's look for this frame (opacity, rise; hidden, so out of the tab order, when fully faded; and inert,
    // so neither focusable nor read out, until it is at least half shown)
    const shown = new Map<HTMLElement, string>()
    // the navbar's colour: the frame's (navy over the sunlit surface, white under water), crossfading to navy over the
    // last stretch of the cover after the dive, as the pale section reaches it, and back to white as the dark program
    // index's top edge passes behind the bar; one writer for all of them
    let navShown = ''
    let navTint = ''
    let navToPale = 0
    let navToDark = 0
    const paintNav = () => {
      const color = navTint && mixRgb(mixRgb(navTint, NAV_INK, navToPale), NAV_WHITE, navToDark)
      if (nav.current && color && color !== navShown) {
        navShown = color
        nav.current.style.color = color
      }
    }
    const place = (el: HTMLElement | null, f: { opacity: number; shift: number }) => {
      const key = `${f.opacity}|${f.shift}`
      if (!el || shown.get(el) === key) return
      shown.set(el, key)
      el.style.opacity = String(f.opacity)
      el.style.transform = `translateY(${f.shift}px)`
      el.style.visibility = f.opacity === 0 ? 'hidden' : 'visible'
      el.toggleAttribute('inert', f.opacity < 0.5)
    }
    // Stages 3–5's copy, part by part (label, each headline word, body, any statistics, CTA): opacity, rise and blur
    const staged = ([[integration.current, integrationReveal], [deepWater.current, deepWaterReveal], [team.current, teamReveal]] as const).flatMap(([el, at]) =>
      el ? [{ el, at, parts: [...el.querySelectorAll<HTMLElement>('[data-part]')], vis: '' }] : [],
    )
    // a part's look for this frame; a part not yet in (or gone) is hidden, so only what shows is read out (a shown part
    // inherits its layer's visibility, so it still goes when the layer does), and the CTA is inert (neither focusable
    // nor read out) until it is at least half shown
    const reveal = (el: HTMLElement, f: Reveal) => {
      const key = `${f.opacity}|${f.shift}|${f.blur}`
      if (shown.get(el) === key) return
      shown.set(el, key)
      el.style.opacity = String(f.opacity)
      el.style.transform = `translateY(${f.shift}px)`
      el.style.filter = f.blur > 0 ? `blur(${f.blur}px)` : 'none'
      el.style.visibility = f.opacity === 0 ? 'hidden' : ''
      if (el.dataset.part === 'cta') el.toggleAttribute('inert', f.opacity < 0.5)
    }
    // the copy at a progress: the frame's visual progress, or while the scene loads the raw scroll (which it starts from)
    const paintCopy = (visual: number) => {
      place(hero.current, heroFade(visual))
      place(vehicle.current, stageCopyFade(visual, VEHICLE_WINDOW))
      for (const s of staged) {
        const r = s.at(visual)
        const vis = r.visible ? 'visible' : 'hidden'
        if (s.vis !== vis) {
          s.vis = vis
          s.el.style.visibility = vis
        }
        // (hidden, the parts keep their last look: the next visible frame sets every one of them)
        if (r.visible) {
          const all = [r.label, ...r.words, r.body, ...r.stats, r.cta]
          s.parts.forEach((el, k) => reveal(el, all[k]))
        }
      }
    }
    scene.onFrame((l) => {
      // the copy follows the visual progress of the frame just drawn (never the raw scroll)
      paintCopy(l.visual)
      // the navbar's colour follows the frame just drawn: solid white once the strip behind its letters is (mostly) under
      // the lens's waterline, solid navy otherwise, set with the frame
      navTint = navTone(l.topWet).color
      paintNav()
      // with ?debug=1 (progress check): this frame's raw scroll, visual progress and headlight levels, as it is drawn
      if (lamp.current) {
        const pct = (x: number) => `${(x * 100).toFixed(2)}%`
        const text = `raw scroll ${pct(l.rawScroll)}   visual ${pct(l.visual)}   wetness ${l.wet.toFixed(3)}   flashlight lens ${l.lens.toFixed(3)}  beams ${l.beams.toFixed(3)}`
        if (lamp.current.textContent !== text) lamp.current.textContent = text
      }
    })
    scene.startLoop()
    void scene.load().catch((e) => fail('model', e))
    // the review hook (scripts drive the scene through it): only with ?debug=1
    const hook = window as unknown as { __water?: WaterScene }
    if (debug) hook.__water = scene

    // the rows the navbar's letters sit over, for the scene to tell how much of them is under the waterline
    const strip = () => {
      const r = nav.current?.getBoundingClientRect()
      const t = nav.current?.querySelector('.nav__brand')?.getBoundingClientRect()
      if (r && t && t.height > 0) scene.setTopStrip(t.top, t.bottom)
      else if (r) scene.setTopStrip(r.top, r.bottom)
    }
    strip()
    // the dive's scroll ends at the bottom of its last stage (Team), whatever follows it on the page
    let scrollEnd = 0
    const diveEnd = () => {
      const last = document.getElementById(STAGE_IDS[STAGE_IDS.length - 1])
      scrollEnd = last ? last.getBoundingClientRect().bottom + window.scrollY : document.documentElement.scrollHeight
      scene.setScrollEnd(last ? scrollEnd : null)
    }
    diveEnd()
    // while the scene loads, what shows follows the scroll as the scene will (see ./bootPoster): the Hero's picture only
    // at the Hero, the stage's own tone anywhere else (never the Hero's sub over another stage), the copy and the navbar's
    // colour for that place; the scene then starts where the reader is (its progress starts at the raw scroll)
    const loading = () => {
      if (firstFrame) return
      const raw = rawScroll(window.scrollY, scrollEnd, window.innerHeight)
      showBoot(bootView(raw))
      paintCopy(raw)
      navTint = raw < NAV_DRY_UNTIL ? NAV_INK : NAV_WHITE
      paintNav()
    }
    loading()
    // after the dive: the pale section rising over the settled Team stage, from the scroll alone (see ./beyond).
    // Stage 5 (the canvas and its copy) scales back about the centre of the screen, under a darkening that also blurs
    // it; at 0 every one of these is cleared, so its approved pixels come back exactly.
    // Covering, Beyond is an ordinary page: it scrolls on, followed by the program index and the footer (plain sections,
    // no further cover); the navbar takes a backing as they pass under it, and crossfades to the index's white on navy
    // as its top edge passes behind the bar.
    let sectionTop = Infinity
    let programTop = Infinity
    let bar = { top: 0, bottom: 0 }
    const measureSection = () => {
      // (not laid out, it has not come in)
      const top = (el: HTMLElement | null) => {
        const r = el?.getBoundingClientRect()
        return r && r.height > 0 ? r.top + window.scrollY : Infinity
      }
      sectionTop = top(beyond.current)
      programTop = top(program.current)
      const r = nav.current?.getBoundingClientRect()
      bar = r ? { top: r.top, bottom: r.bottom } : { top: 0, bottom: 0 }
    }
    measureSection()
    const sectionParts = beyond.current ? [...beyond.current.querySelectorAll<HTMLElement>('[data-part]')] : []
    const lift = (parts: HTMLElement[], t: number) => {
      const r = beyondReveal(t)
      const looks = [r.label, r.title, r.body, r.columns]
      parts.forEach((el, k) => {
        const f = looks[k]
        const key = `${f.opacity}|${f.shift}`
        if (shown.get(el) === key) return
        shown.set(el, key)
        el.style.opacity = String(f.opacity)
        el.style.transform = f.shift ? `translateY(${f.shift}px)` : ''
      })
    }
    const darken = (el: HTMLElement | null, on: boolean, dim: number, blurPx: number) => {
      if (!el) return
      el.style.visibility = on ? 'visible' : 'hidden'
      el.style.backgroundColor = on ? `rgba(3, 10, 24, ${dim})` : ''
      const blur = on && blurPx > 0 ? `blur(${blurPx}px)` : ''
      el.style.backdropFilter = blur
      el.style.setProperty('-webkit-backdrop-filter', blur)
    }
    let coverShown = ''
    let navBacked = ''
    const cover = () => {
      const t = coverProgress(window.scrollY, sectionTop, window.innerHeight)
      const look = coverLook(t)
      const key = `${look.scale}|${look.dim}|${look.blur}|${look.radius}`
      if (key !== coverShown) {
        coverShown = key
        const on = t > 0
        const scale = on ? `scale(${look.scale})` : ''
        if (canvas.current) canvas.current.style.transform = scale
        if (team.current) team.current.style.transform = scale
        if (page.current) page.current.style.background = on ? 'var(--navy-950)' : ''
        darken(depth.current, on, look.dim, look.blur)
        beyond.current?.style.setProperty('--rw-beyond-radius', `${look.radius}px`)
      }
      lift(sectionParts, t)
      navToPale = navToSection(t)
      navToDark = navOverDark(programTop - window.scrollY, bar.top, bar.bottom)
      paintNav()
      // Beyond, then the index and the footer, scrolling on under the navbar: the bar takes the colour of what is under
      // it (pale, then navy as the boundary passes), so nothing runs into its letters
      const backing = navBacking(window.scrollY, sectionTop)
      const tone = mixRgb(NAV_WHITE, NAV_NAVY, navToDark)
      const fill = backing > 0 ? tone.replace('rgb(', 'rgba(').replace(')', `, ${backing})`) : ''
      if (nav.current && fill !== navBacked) {
        navBacked = fill
        nav.current.style.backgroundColor = fill
      }
    }
    cover()
    const onScroll = () => { loading(); cover() }
    window.addEventListener('scroll', onScroll, { passive: true })
    // where the Stage 4 copy is at rest, for the headlight beams to cross it: its label and headline (the upper beam),
    // and its body and CTA (the lower), from the layout (so neither the reveal's rise nor its fade moves them)
    const calm = () => {
      const layer = deepWater.current
      if (!layer) return scene.setCopyTargets(null)
      const at = layer.getBoundingClientRect()
      const box = (sel: string) => {
        const els = [...layer.querySelectorAll<HTMLElement>(sel)].filter((el) => el.offsetWidth > 0 && el.offsetHeight > 0)
        if (!els.length) return { left: 0, top: 0, right: 0, bottom: 0 }
        return {
          left: at.left + Math.min(...els.map((el) => el.offsetLeft)), top: at.top + Math.min(...els.map((el) => el.offsetTop)),
          right: at.left + Math.max(...els.map((el) => el.offsetLeft + el.offsetWidth)), bottom: at.top + Math.max(...els.map((el) => el.offsetTop + el.offsetHeight)),
        }
      }
      scene.setCopyTargets({ upper: box('.eyebrow, .rw-copy__title'), lower: box('.rw-copy__body, .link-arrow') })
    }
    calm()
    void document.fonts?.ready.then(() => alive && calm())
    // the web fonts load without holding back the page, so they can arrive after the first measure: measure again
    const onFonts = () => alive && calm()
    document.fonts?.addEventListener('loadingdone', onFonts)
    const onResize = () => { diveEnd(); measureSection(); scene.resize(); strip(); calm(); cover(); loading() }
    const onMove = (e: PointerEvent) => { if (e.pointerType !== 'touch') scene.setPointer(e.clientX, e.clientY) }
    const onLeave = () => scene.clearPointer()
    window.addEventListener('resize', onResize)
    window.addEventListener('pointermove', onMove)
    document.documentElement.addEventListener('pointerleave', onLeave)

    const timer = !debug ? 0 : window.setInterval(() => {
      if (!stats.current) return
      const s = scene.stats()
      stats.current.textContent = [
        `${s.fps.toFixed(0)} fps   frame p50 ${s.p50.toFixed(1)} / p95 ${s.p95.toFixed(1)} / max ${s.max.toFixed(1)} ms`,
        `long frames (>25ms, 2s) ${s.long}   cpu/frame p50 ${s.cpu.p50.toFixed(1)} / p95 ${s.cpu.p95.toFixed(1)} ms`,
        `draw calls ${s.drawCalls}   triangles ${Math.round(s.triangles / 1000)}k`,
        `phase ${s.phase}   reflection ${s.reflection ? 'on' : 'off'}   camera y ${s.cameraY.toFixed(2)} m`,
        `canvas ${s.canvas[0]}×${s.canvas[1]} @${s.dpr}x   programs ${s.programs}`,
        `GLB ${(s.model.bytes / 1048576).toFixed(1)} MB, ${s.model.meshesInFile} meshes, ${Math.round(s.model.triangles / 1000)}k tris, ${Math.round(s.model.loadMs)} ms`,
        `scroll ${(s.progress * 100).toFixed(0)}%`,
      ].join('\n')
    }, STATS_MS)

    return () => {
      alive = false
      window.clearInterval(timer)
      window.clearInterval(watchdog)
      cancelFade()
      window.removeEventListener('resize', onResize)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('pointermove', onMove)
      document.documentElement.removeEventListener('pointerleave', onLeave)
      document.fonts?.removeEventListener('loadingdone', onFonts)
      if (hook.__water === scene) delete hook.__water
      scene.dispose()
      uninstallNav()
    }
  }, [])

  return (
    <div ref={page} className="rw-page">
      {/* (hidden until the scene's first complete frame, under the loading picture: see ./bootPoster) */}
      <canvas ref={canvas} className="rw-canvas" aria-hidden="true" />
      {/* the site's navbar, its colours set with each frame (see paintNav) */}
      <Nav headerRef={nav} className="rw-nav" heroTone={false} />
      {debug && <pre ref={stats} className="rw-stats" aria-label="Performance statistics" />}
      {debug && <pre ref={lamp} className="rw-lamp" aria-label="Flashlight check" />}
      {/* the five stages of scroll, each with its copy (fixed over the canvas, shown and hidden from the visual progress) */}
      <main className="rw-track">
        <Stage index={0} debug={debug}>
          <div ref={hero} className="rw-hero" style={atHero ? { opacity: 1 } : { opacity: 0, visibility: 'hidden' }} inert={!atHero}>
            <p className="eyebrow">{HERO_COPY.eyebrow}</p>
            <h1 id="rw-hero-title" className="hero__title rw-hero__title">
              {HERO_COPY.heading.map((line) => <span key={line} className="rw-hero__line">{line}</span>)}
            </h1>
            <p className="hero__body">{HERO_COPY.body}</p>
            <div className="hero__actions">
              <a className="btn" href={HERO_COPY.primary.href}>{HERO_COPY.primary.label}</a>
              <a className="link-arrow" href={HERO_COPY.secondary.href}>
                {HERO_COPY.secondary.label} <span aria-hidden="true">→</span>
              </a>
            </div>
          </div>
        </Stage>
        <Stage index={1} debug={debug}>
          <div ref={vehicle} className="rw-copy" data-chapter={VEHICLE_COPY.id} data-side={VEHICLE_COPY.side} style={{ opacity: 0, visibility: 'hidden' }}>
            <p className="eyebrow">
              <span className="eyebrow__index">{VEHICLE_COPY.index}</span>
              <span aria-hidden="true"> • </span>
              {VEHICLE_COPY.kicker}
            </p>
            <h2 id="rw-vehicle-title" className="rw-copy__title">
              {VEHICLE_COPY.title.map((line) => <span key={line} className="rw-copy__line">{line}</span>)}
            </h2>
            <p className="rw-copy__body">{VEHICLE_COPY.body}</p>
            <Cta chapter={VEHICLE_COPY} />
          </div>
        </Stage>
        <Stage index={2} debug={debug}>
          <StagedCopy sectionRef={integration} copy={INTEGRATION_COPY} words={INTEGRATION_WORDS} stage={3} titleId="rw-integration-title" />
        </Stage>
        <Stage index={3} debug={debug}>
          <StagedCopy sectionRef={deepWater} copy={DEEP_WATER_COPY} words={DEEP_WATER_WORDS} stage={4} titleId="rw-deep-water-title" />
        </Stage>
        <Stage index={4} debug={debug}>
          <StagedCopy sectionRef={team} copy={TEAM_COPY} words={TEAM_WORDS} stage={5} titleId="rw-team-title" />
        </Stage>
        {/* after the dive (outside its five screens): Stage 5's reading hold, then the section that rises over it */}
        <div ref={depth} className="rw-depth" aria-hidden="true" />
        <div className="rw-beyond-hold" style={{ height: `${BEYOND_HOLD_VH}vh` }} aria-hidden="true" />
        <BeyondSection live sectionRef={beyond} />
        {/* then, as ordinary sections, the program index */}
        <ProgramSection sectionRef={program} />
      </main>
      <SiteFooter />
    </div>
  )
}

/**
 * One stage of scroll (a screen tall), the place its stage address (/#team) leads to: focusable (for a keyboard jump
 * to it), named after the chapter it shows, and holding that chapter's copy.
 */
function Stage({ index, debug, children }: { index: number; debug: boolean; children: ReactNode }) {
  const s = STAGES[index]
  return (
    <section id={STAGE_IDS[index]} className="rw-stage" tabIndex={-1} aria-label={STAGE_LABELS[index]}>
      {debug && (
        <div className="rw-safe" data-side={s.textSide}>
          <span className="rw-safe__label">{s.label}</span>
          <span className="rw-safe__note">text-safe area ({s.textSide})</span>
        </div>
      )}
      {children}
    </section>
  )
}

/**
 * A chapter's CTA, if it has a genuine destination (never a link to its own chapter). On the dive, a CTA without one
 * keeps its footprint (an invisible, unread, unfocusable placeholder, not a link), so the approved layout of its stage
 * does not move.
 */
function Cta({ chapter, part }: { chapter: Chapter; part?: boolean }) {
  const cta = ctaDestination(chapter)
  if (!cta) {
    return part ? (
      <span className="link-arrow rw-cta-reserve" aria-hidden="true">
        {chapter.cta.label} <span>→</span>
      </span>
    ) : null
  }
  return (
    <a className="link-arrow" href={cta.href} {...(part ? { 'data-part': 'cta', style: { opacity: 0, visibility: 'hidden' as const }, inert: true } : {})}>
      {cta.label} <span aria-hidden="true">→</span>
    </a>
  )
}

/**
 * A stage's copy revealed part by part (Stages 3–5): the label, each headline word in the content's own lines, the
 * body, any statistics and the CTA, each a [data-part] the page sets every frame from the visual progress. Hidden
 * until then.
 */
function StagedCopy(props: { sectionRef: Ref<HTMLDivElement>; copy: Chapter; words: readonly (readonly string[])[]; stage: number; titleId: string }) {
  const { sectionRef, copy, words, stage, titleId } = props
  return (
    <div
      ref={sectionRef}
      className="rw-copy rw-copy--reveal"
      data-chapter={copy.id}
      data-side={copy.side}
      data-stage={stage}
      style={{ visibility: 'hidden' }}
    >
      <p className="eyebrow" data-part="label" style={{ opacity: 0 }}>
        <span className="eyebrow__index">{copy.index}</span>
        <span aria-hidden="true"> • </span>
        {copy.kicker}
      </p>
      <h2 id={titleId} className="rw-copy__title">
        {words.map((line) => (
          <span key={line.join(' ')} className="rw-copy__line">
            {line.map((word, j) => (
              <Fragment key={word}>
                {j > 0 && ' '}
                <span className="rw-word" data-part="word" style={{ opacity: 0 }}>{word}</span>
              </Fragment>
            ))}
          </span>
        ))}
      </h2>
      <p className="rw-copy__body" data-part="body" style={{ opacity: 0 }}>{copy.body}</p>
      {copy.stats && (
        <dl className="rw-figures">
          {copy.stats.map((s) => (
            <div key={s.label} className="rw-figure" data-part="stat" style={{ opacity: 0 }}>
              <dt className="rw-figure__label">{s.label}</dt>
              <dd className="rw-figure__value">{s.value}</dd>
            </div>
          ))}
        </dl>
      )}
      <Cta chapter={copy} part />
    </div>
  )
}
