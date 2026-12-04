import type { ReactNode } from 'react'
import { CHAPTERS, type ChapterId } from './engineering'

/** A chapter's number, name, title and lead (each comes in on its own as the chapter arrives, see Chapters). */
export function ChapterHead({ id, title, children }: { id: ChapterId; title: string; children: ReactNode }) {
  const c = CHAPTERS.find((x) => x.id === id)!
  return (
    <div className="ep-chapter__head">
      <p className="ep-chapter__label" data-reveal=""><span className="ep-chapter__n">{c.n}</span><span className="ep-chapter__name">{c.label}</span></p>
      <h2 id={`ep-${id}-title`} className="ep-chapter__title" data-reveal="">{title}</h2>
      <div className="ep-chapter__lead" data-reveal="">{children}</div>
    </div>
  )
}
