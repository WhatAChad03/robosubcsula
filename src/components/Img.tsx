import type { Media } from '../content/media'

/**
 * A picture from the site's media lists, at its own size (so the page keeps its layout while it loads). Lazy unless
 * `eager` (the picture at the top of a page, which loads first).
 */
export function Img({ pic, eager = false, className }: { pic: Media; eager?: boolean; className?: string }) {
  return (
    <img
      className={className}
      src={pic.src}
      alt={pic.alt}
      width={pic.w}
      height={pic.h}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      {...(eager ? { fetchPriority: 'high' as const } : {})}
    />
  )
}
