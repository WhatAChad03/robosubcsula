import type { Ref } from 'react'
import { PROGRAM } from '../../content/copy'

/**
 * "Explore RoboSubLA": after Beyond the waterline, a dark editorial index of the program's four destination pages
 * (Vehicle, Engineering, Competition, Team), as plain content until those pages exist (no links, so nothing leads to a
 * page that is not there). An ordinary section on the dive and on the static page alike: a short label and
 * introduction, then the rows.
 */
export function ProgramSection({ sectionRef }: { sectionRef?: Ref<HTMLElement> }) {
  return (
    <section ref={sectionRef} id="program" className="rw-program" aria-labelledby="rw-program-title">
      <div className="rw-program__inner">
        <h2 id="rw-program-title" className="eyebrow rw-program__label">{PROGRAM.eyebrow}</h2>
        <p className="rw-program__intro">{PROGRAM.intro}</p>
        <ol className="rw-program__index">
          {PROGRAM.items.map((item) => (
            <li key={item.index} className="rw-program__row">
              <span className="rw-program__number" aria-hidden="true">{item.index}</span>
              <h3 className="rw-program__name">{item.title}</h3>
              <p className="rw-program__desc">{item.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}
