interface Props {
  text?: string
  /** Explicit line breaks (the mockup sets one short phrase per line). */
  lines?: readonly string[]
  as?: 'h1' | 'h2'
  id?: string
  className?: string
}

/**
 * A heading set in fixed lines (one span per line, one per word, so CSS can keep a line from wrapping). Assistive
 * technology reads it as one sentence (aria-label); the spans are hidden from it. The class names (reveal__line,
 * reveal__word) are those of the scroll-revealed headings it replaced, kept so the styles still apply.
 */
export function LineHeading({ text, lines, as: Tag = 'h2', id, className }: Props) {
  const all = lines ?? [text ?? '']
  return (
    <Tag id={id} className={className} aria-label={all.join(' ')}>
      {all.map((line, li) => (
        <span key={li} className="reveal__line" aria-hidden="true">
          {line.split(/\s+/).filter(Boolean).map((w, i) => (
            <span key={i}>
              {i > 0 ? ' ' : ''}
              <span className="reveal__word">{w}</span>
            </span>
          ))}
        </span>
      ))}
    </Tag>
  )
}
