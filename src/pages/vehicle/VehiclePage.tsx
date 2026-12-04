import { useState } from 'react'
import { Nav } from '../../components/Nav'
import { SiteFooter } from '../../components/SiteFooter'
import { PAGES } from '../../content/pages'
import { PROGRAM } from '../../content/copy'
import { usePageMeta } from '../../lib/usePageMeta'
import { Img } from '../../components/Img'
import { MOTIONS, type MotionId, PARTS, type PartId, SPECS, THRUSTERS, thrusterRoles, VEHICLE_MEDIA } from './vehicle'
import './vehicle.css'

/**
 * /vehicle: Wailord as a product, in the site's own language. A light studio heading (the homepage's sunlit Hero, as a
 * page) that says what it is and who built it, the specifications on white as a quick reference, the vehicle pulled
 * apart on navy (how its parts fit together, each lit from its key), the thruster layout on deep blue (how it moves:
 * which thrusters each movement uses, worked out from the model's geometry), then one way on to Engineering and the
 * footer. Every picture is a render of the vehicle's own model but the closing
 * background, which is generated, illustrative and has no vehicle in it. Nothing waits for an animation; with reduced
 * motion nothing moves at all.
 */
export default function VehiclePage() {
  const meta = PAGES.vehicle.meta
  usePageMeta(meta.title, meta.description)
  return (
    <div className="vp-page">
      <Nav current="vehicle" heroTone={false} />
      <main className="vp-main">
        <Hero />
        <Specs />
        <Architecture />
        <Propulsion />
        <Next />
      </main>
      <SiteFooter />
    </div>
  )
}

function Hero() {
  return (
    <header className="vp-hero">
      <div className="vp-hero__text">
        <p className="eyebrow vp-hero__label"><span className="vp-hero__index">01</span><span aria-hidden="true"> • </span>Vehicle</p>
        <h1 className="vp-hero__title" tabIndex={-1} data-route-focus="">Wailord</h1>
        <p className="vp-hero__kind">Autonomous underwater vehicle</p>
        <p className="vp-hero__lead">
          RoboSubLA’s vehicle for the RoboSub competition, designed, built and tested by students at Cal State LA.
        </p>
        {/* (the page's one qualification of its pictures) */}
        <p className="vp-hero__note">Images on this page show a 3D visualization of Wailord; some colours and details differ from the built vehicle.</p>
      </div>
      <figure className="vp-hero__figure">
        <Img pic={VEHICLE_MEDIA.hero} eager />
      </figure>
    </header>
  )
}

function Specs() {
  return (
    <section className="vp-specs" aria-labelledby="vp-specs-title">
      <div className="vp-specs__head">
        <h2 id="vp-specs-title" className="vp-title">Vehicle at a glance</h2>
        <p className="vp-specs__source">Counts that the team’s CAD render and a photo of the built vehicle agree on.</p>
      </div>
      <dl className="vp-specs__list">
        {SPECS.map((s) => (
          <div key={s.label} className="vp-specs__row">
            <dt className="vp-specs__label">{s.label}</dt>
            <dd className="vp-specs__data">
              <span className="vp-specs__value">{s.value}</span>
              {s.detail && <span className="vp-specs__detail">{s.detail}</span>}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

function Architecture() {
  // the part chosen (a click, a tap, Enter or Space, on its description or its marker; the same choice for both), and
  // a preview under the mouse while nothing is chosen (never a touch: a tap chooses)
  const [selected, setSelected] = useState<PartId | null>(null)
  const [preview, setPreview] = useState<PartId | null>(null)
  const shown = selected ?? preview
  const choose = (id: PartId | null) => { setSelected((v) => (id !== null && v === id ? null : id)); setPreview(null) }
  const hover = (id: PartId | null) => (e: React.PointerEvent) => { if (e.pointerType === 'mouse' && selected === null) setPreview(id) }
  return (
    <section className="vp-arch" aria-labelledby="vp-arch-title" onKeyDown={(e) => { if (e.key === 'Escape' && selected) choose(null) }}>
      <div className="vp-arch__head">
        <h2 id="vp-arch-title" className="vp-title">Physical architecture</h2>
        <div className="vp-arch__intro">
          <p className="vp-text">
            The bulkheads and rails form the frame. The bulkheads hold the pressure housings in line, the rails tie them
            together along the vehicle, and the thrusters mount around the outside.
          </p>
          <p className="vp-arch__hint">Choose a part to find it in the exploded view.</p>
        </div>
      </div>
      {/* the controls: one set, before the picture in reading and tab order (a list beside the picture on large
          screens, a row of named buttons above it on small ones) */}
      <div className="vp-arch__key" role="group" aria-label="Components">
        <button type="button" className="vp-arch__all" aria-pressed={selected === null} onClick={() => choose(null)}>
          All parts
        </button>
        {PARTS.map((p, i) => (
          <button
            key={p.id}
            type="button"
            className="vp-arch__part"
            data-part={p.id}
            aria-pressed={selected === p.id}
            {...(shown === p.id ? { 'data-on': '' } : {})}
            onClick={() => choose(p.id)}
            onPointerEnter={hover(p.id)}
            onPointerLeave={hover(null)}
          >
            <span className="vp-arch__n" aria-hidden="true">
              <span className="vp-arch__num">{i + 1}</span>
              <span className="vp-arch__tick">✓</span>
            </span>
            <span className="vp-arch__title">
              <span className="vp-arch__name">{p.label}</span>
              {/* (always there, so a row is the same size chosen or not; shown only when chosen) */}
              <span className="vp-arch__state" aria-hidden="true" {...(selected === p.id ? { 'data-shown': '' } : {})}>✓ Selected</span>
            </span>
            <span className="vp-arch__about">{p.text}</span>
          </button>
        ))}
      </div>
      <figure className="vp-arch__figure" {...(shown ? { 'data-focus': '' } : {})}>
        <div className="vp-arch__picture">
          <Img pic={VEHICLE_MEDIA.exploded} className="vp-arch__base" />
          {PARTS.map((p) => (
            <img
              key={p.id}
              className="vp-arch__highlight"
              data-part={p.id}
              {...(shown === p.id ? { 'data-on': '' } : {})}
              src={p.highlight}
              alt=""
              width={VEHICLE_MEDIA.exploded.w}
              height={VEHICLE_MEDIA.exploded.h}
              loading="lazy"
              decoding="async"
            />
          ))}
          {/* (the pointer's and touch's way to the same parts; the buttons above are everyone's) */}
          <div className="vp-arch__markers" aria-hidden="true">
            {PARTS.map((p, i) => (
              <button
                key={p.id}
                type="button"
                tabIndex={-1}
                className="vp-arch__marker"
                data-side={p.side}
                {...(shown === p.id ? { 'data-on': '' } : {})}
                style={{ left: `${p.at[0] * 100}%`, top: `${p.at[1] * 100}%` }}
                onPointerEnter={hover(p.id)}
                onPointerLeave={hover(null)}
                onClick={() => choose(p.id)}
              >
                <span className="vp-arch__dot">{i + 1}</span>
                <span className="vp-arch__tag">{p.label}</span>
              </button>
            ))}
          </div>
        </div>
      </figure>
      {/* small screens: the chosen part's description right under the picture. Every description sits in the same
          place, all but one hidden, so the panel is always as tall as the longest at this width and text size */}
      <div className="vp-arch__detail">
        <div data-for="all" {...(selected === null ? { 'data-active': '' } : { 'aria-hidden': true })}>
          <p className="vp-arch__detail-name">All parts</p>
          <p className="vp-arch__detail-text">The whole vehicle, pulled apart. Choose a part above to find it in the view.</p>
        </div>
        {PARTS.map((p, i) => (
          <div key={p.id} data-for={p.id} {...(selected === p.id ? { 'data-active': '' } : { 'aria-hidden': true })}>
            <p className="vp-arch__detail-name"><span className="vp-arch__detail-n" aria-hidden="true">{i + 1}</span>{p.label}</p>
            <p className="vp-arch__detail-text">{p.text}</p>
          </div>
        ))}
      </div>
    </section>
  )
}

const list = (ids: number[]) => (ids.length > 1 ? `${ids.slice(0, -1).join(', ')} and ${ids.at(-1)}` : String(ids[0]))

function Propulsion() {
  const [motion, setMotion] = useState<MotionId>('surge')
  const roles = thrusterRoles(motion)
  const m = MOTIONS.find((x) => x.id === motion)!
  const used = roles.filter((r) => r.sign !== 0).map((r) => r.id)
  const { w, h } = VEHICLE_MEDIA.top
  // in reading order (and on small screens, in this order down the page): what this is, the choices, the diagram they
  // change (titled with the example it draws), how that example comes about, then the key and the qualification
  return (
    <section className="vp-prop" aria-labelledby="vp-prop-title">
      <div className="vp-prop__head">
        <h2 id="vp-prop-title" className="vp-title">Propulsion</h2>
        <p className="vp-text vp-prop__lead">
          Four thrusters point straight down; four sit at the corners, set at an angle to the vehicle’s length. Choose a
          movement to see how they combine.
        </p>
      </div>
      <div className="vp-prop__motions">
        {(['horizontal', 'vertical'] as const).map((group) => (
          <div key={group} className="vp-prop__group" role="group" aria-labelledby={`vp-prop-${group}`}>
            <p id={`vp-prop-${group}`} className="vp-prop__groupname">{group === 'horizontal' ? 'Horizontal thrusters' : 'Vertical thrusters'}</p>
            {MOTIONS.filter((x) => x.group === group).map((x) => (
              <button key={x.id} type="button" aria-pressed={x.id === motion} onClick={() => setMotion(x.id)}>
                <span className="vp-prop__motion">{x.label}</span>
                <span className="vp-prop__does">{x.does}</span>
                {/* (in every button, shown only on the chosen one: a cue beyond colour that moves nothing) */}
                <span className="vp-prop__tick" aria-hidden="true" {...(x.id === motion ? { 'data-shown': '' } : {})}>✓</span>
              </button>
            ))}
          </div>
        ))}
      </div>
      <figure className="vp-prop__figure">
        <p className="vp-prop__status" aria-live="polite">
          <span className="vp-prop__now">{m.label} — {m.shown.toLowerCase()}</span>
          <span className="vp-prop__which">Thrusters {list(used)}</span>
        </p>
        <div className="vp-prop__picture">
          <Img pic={VEHICLE_MEDIA.top} />
          <svg className="vp-prop__overlay" viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
            <defs>
              <marker id="vp-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="4.5" markerHeight="4.5" orient="auto-start-reverse">
                <path d="M0 0 L10 5 L0 10 z" fill="currentColor" />
              </marker>
            </defs>
            <g className="vp-prop__front">
              <line x1={w - 170} y1={h / 2} x2={w - 30} y2={h / 2} markerEnd="url(#vp-arrow)" />
              <text x={w - 100} y={h / 2 - 26}>FRONT</text>
            </g>
            {THRUSTERS.map((t) => {
              const sign = roles.find((r) => r.id === t.id)!.sign
              const x = t.at[0] * w
              const y = t.at[1] * h
              const vertical = Math.abs(t.axis[1]) > 0.5
              // a horizontal thruster's thrust line on the top view: right is the model's +x (front), down its +z (right side)
              const len = Math.hypot(t.axis[0], t.axis[2])
              const dir = sign < 0 ? -1 : 1
              const dx = (t.axis[0] / len) * 130 * dir
              const dy = (t.axis[2] / len) * 130 * dir
              return (
                <g key={t.id} className="vp-thruster" data-id={t.id} data-sign={sign} data-kind={vertical ? 'vertical' : 'horizontal'}>
                  {vertical ? (
                    <>
                      <circle className="vp-thruster__ring" cx={x} cy={y} r={50} />
                      {sign >= 0 ? <circle className="vp-thruster__up" cx={x} cy={y} r={13} /> : (
                        <path className="vp-thruster__down" d={`M${x - 20} ${y - 20} L${x + 20} ${y + 20} M${x + 20} ${y - 20} L${x - 20} ${y + 20}`} />
                      )}
                    </>
                  ) : (
                    <>
                      <circle className="vp-thruster__ring" cx={x} cy={y} r={34} />
                      <line className="vp-thruster__line" x1={x - dx * 0.25} y1={y - dy * 0.25} x2={x + dx} y2={y + dy} {...(sign !== 0 ? { markerEnd: 'url(#vp-arrow)' } : {})} />
                    </>
                  )}
                  <text className="vp-thruster__id" x={x + (vertical ? 0 : t.at[0] < 0.5 ? -62 : 62)} y={y + (t.at[1] < 0.5 ? -72 : 96)}>{t.id}</text>
                </g>
              )
            })}
          </svg>
        </div>
      </figure>
      {/* every explanation in the same place, only the chosen one shown: the area is always as tall as the longest */}
      <div className="vp-prop__explain">
        {MOTIONS.map((x) => (
          <p key={x.id} data-for={x.id} {...(x.id === motion ? { 'data-active': '' } : { 'aria-hidden': true })}>{x.explain}</p>
        ))}
      </div>
      <div className="vp-prop__aside">
        <p className="vp-prop__legend">
          <span><i className="vp-key vp-key--push" aria-hidden="true" />Pushing that way</span>
          <span><i className="vp-key vp-key--up" aria-hidden="true" />Pushing up</span>
          <span><i className="vp-key vp-key--down" aria-hidden="true" />Pushing down</span>
          <span><i className="vp-key vp-key--off" aria-hidden="true" />Idle</span>
        </p>
        <p className="vp-prop__note">
          Top view, front to the right as in the 3D model. A schematic from the model’s thruster positions and angles; how hard each
          thruster runs is up to the control software.
        </p>
      </div>
    </section>
  )
}

function Next() {
  const engineering = PROGRAM.items.find((i) => i.title === 'Engineering')!
  return (
    <section className="vp-next" aria-labelledby="vp-next-title">
      <Img pic={VEHICLE_MEDIA.water} className="vp-next__water" />
      <div className="vp-next__inner">
        <p className="eyebrow vp-next__label">Next <span aria-hidden="true">•</span> {engineering.index} Engineering</p>
        <h2 id="vp-next-title" className="vp-next__title">How it’s built</h2>
        <p className="vp-next__text">{engineering.body}</p>
        <a className="vp-next__link" href="/engineering">Explore engineering <span aria-hidden="true">→</span></a>
      </div>
    </section>
  )
}
