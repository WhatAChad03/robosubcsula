import { useState } from 'react'
import { BEYOND } from '../../content/copy'
import { ChapterHead } from './ChapterHead'
import { DISCIPLINES, type DisciplineId, LINKS, NODES } from './engineering'

/**
 * Chapter 04: the disciplines as a map of what depends on what. Every connection is listed in the caption, so nothing
 * depends on the pointer: choosing a discipline (click, tap, Enter or Space) only highlights its share. Nothing changes
 * on hover, so the pressed filter, the summary, the map and the numbered legend always show the same discipline.
 */
export function Integration() {
  // the discipline chosen (a click, a tap, Enter or Space; Escape for all of them)
  const [selected, choose] = useState<DisciplineId | null>(null)
  const d = DISCIPLINES.find((x) => x.id === selected)
  const at = Object.fromEntries(NODES.map((n) => [n.id, n.at]))
  return (
    <section
      id="integration"
      data-chapter=""
      className="ep-chapter ep-int"
      aria-labelledby="ep-integration-title"
      onKeyDown={(e) => { if (e.key === 'Escape' && selected) choose(null) }}
    >
      <ChapterHead id="integration" title="Where the disciplines meet">
        <p>None of the three works alone. Choose a discipline to see the parts it shapes and where its work meets the others.</p>
      </ChapterHead>
      <div className="ep-int__controls">
        <div className="ep-int__choices" role="group" aria-label="Disciplines">
          <button type="button" aria-pressed={selected === null} onClick={() => choose(null)}>All</button>
          {DISCIPLINES.map((x) => (
            <button
              key={x.id}
              type="button"
              aria-pressed={selected === x.id}
              onClick={() => choose(x.id)}
            >
              {x.label}
            </button>
          ))}
        </div>
        {/* every summary in the same place, only one shown: the panel is always as tall as the longest */}
        <div className="ep-map__about" aria-live="polite">
          <p data-for="all" {...(!d ? { 'data-active': '' } : { 'aria-hidden': true })}>
            <span className="ep-map__about-name">All disciplines</span>
            Five connections hold the vehicle together; each discipline is responsible for some of them.
          </p>
          {DISCIPLINES.map((x) => (
            <p key={x.id} data-for={x.id} {...(d?.id === x.id ? { 'data-active': '' } : { 'aria-hidden': true })}>
              <span className="ep-map__about-name">{x.n} {x.label}</span>
              {x.text}
            </p>
          ))}
        </div>
      </div>
      <figure className="ep-figure ep-map" {...(d ? { 'data-focus': '' } : {})}>
        <div className="ep-map__canvas" aria-hidden="true">
          <div className="ep-map__field">
            <svg className="ep-map__lines" viewBox="0 0 100 100" preserveAspectRatio="none">
              {LINKS.map((l) => (
                <line
                  key={l.n}
                  data-id={l.n}
                  {...(d?.links.includes(l.n) ? { 'data-on': '' } : {})}
                  x1={at[l.from][0] * 100}
                  y1={at[l.from][1] * 100}
                  x2={at[l.to][0] * 100}
                  y2={at[l.to][1] * 100}
                  vectorEffect="non-scaling-stroke"
                />
              ))}
            </svg>
            {LINKS.map((l) => (
              <span
                key={l.n}
                className="ep-map__badge"
                data-id={l.n}
                {...(d?.links.includes(l.n) ? { 'data-on': '' } : {})}
                style={{ left: `${((at[l.from][0] + at[l.to][0]) / 2) * 100}%`, top: `${((at[l.from][1] + at[l.to][1]) / 2) * 100}%` }}
              >
                {l.n}
              </span>
            ))}
            {NODES.map((n) => (
              <span
                key={n.id}
                className="ep-map__node"
                data-id={n.id}
                {...(d?.nodes.includes(n.id) ? { 'data-on': '' } : {})}
                style={{ left: `${n.at[0] * 100}%`, top: `${n.at[1] * 100}%` }}
              >
                {n.label}
              </span>
            ))}
          </div>
        </div>
        <figcaption>
          <span className="ep-fig">Fig. 4.1</span> What depends on what, as the team’s CAD design and workshop photo show it.
          <ol className="ep-map__list">
            {LINKS.map((l) => (
              <li key={l.n} data-id={l.n} {...(d?.links.includes(l.n) ? { 'data-on': '' } : {})}>
                <span className="ep-map__n" aria-hidden="true">{l.n}</span>
                <span>{l.text}</span>
              </li>
            ))}
          </ol>
        </figcaption>
      </figure>
      <div className="ep-stages">
        <p className="ep-stages__label">How the work comes together</p>
        <ol>
          {BEYOND.columns.map((c, i) => (
            <li key={c.title}>
              <span className="ep-sub" aria-hidden="true">4.{i + 1}</span>
              <h3>{c.title}</h3>
              <p>{c.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}
