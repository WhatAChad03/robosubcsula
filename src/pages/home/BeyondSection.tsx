import type { Ref } from 'react'
import { BEYOND } from '../../content/copy'

/**
 * "Beyond the waterline": after the Team stage, the same copy on the dive (`live`: it rises over Stage 5, its parts
 * set from the scroll by the page, see ./beyond) and on the static page (an ordinary stacked section). Editorial type
 * on a pale page: the label and its waterline hairline, the headline with the body beside it, then the work in three
 * columns (design, integrate, validate) set apart by hairlines alone.
 */
export function BeyondSection({ live = false, sectionRef }: { live?: boolean; sectionRef?: Ref<HTMLElement> }) {
  const hidden = live ? { opacity: 0 } : undefined
  return (
    <section ref={sectionRef} id="beyond" className={live ? 'rw-beyond rw-beyond--live' : 'rw-beyond'} aria-labelledby="rw-beyond-title">
      <div className="rw-beyond__inner">
        <p className="eyebrow rw-beyond__label" data-part="label" style={hidden}>{BEYOND.eyebrow}</p>
        <h2 id="rw-beyond-title" className="rw-beyond__title" data-part="title" style={hidden}>
          {BEYOND.title.map((line, i) => (
            <span key={line} className="rw-beyond__line">{i > 0 && ' '}{line}</span>
          ))}
        </h2>
        <p className="rw-beyond__body" data-part="body" style={hidden}>{keepDashTogether(BEYOND.body)}</p>
        <div className="rw-beyond__columns" data-part="columns" style={hidden}>
          {BEYOND.columns.map((c) => (
            <div key={c.title} className="rw-beyond__column">
              <h3 className="rw-beyond__step">{c.title}</h3>
              <p className="rw-beyond__note">{c.body}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

/**
 * The body set so a line never starts with the em dash (the word before it keeps it; the line may break after it) and
 * the university's name never splits. The text itself is unchanged.
 */
function keepDashTogether(text: string) {
  return text.split(/(\S+—|Cal State LA)/).map((piece, i) => (i % 2 ? <span key={i} className="rw-nowrap">{piece}</span> : piece))
}
