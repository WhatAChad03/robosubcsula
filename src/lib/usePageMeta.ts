import { useEffect } from 'react'

/**
 * The document's title and description while a page is shown; the previous ones come back when it goes (so the
 * homepage's, from index.html, return with it).
 */
export function usePageMeta(title: string, description: string) {
  useEffect(() => {
    const beforeTitle = document.title
    let meta = document.head.querySelector<HTMLMetaElement>('meta[name="description"]')
    const added = !meta
    if (!meta) {
      meta = document.createElement('meta')
      meta.name = 'description'
      document.head.append(meta)
    }
    const beforeDescription = meta.content
    document.title = title
    meta.content = description
    return () => {
      document.title = beforeTitle
      if (added) meta.remove()
      else meta.content = beforeDescription
    }
  }, [title, description])
}
