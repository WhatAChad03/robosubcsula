import { act, render } from '@testing-library/react'
import fs from 'fs'
import path from 'path'
import { afterEach, describe, expect, it } from 'vitest'
import * as copy from '../../content/copy'
import { PAGE_IDS as ALL_PAGE_IDS } from '../../content/copy'
import { type DetailPageId, PAGES } from '../../content/pages'
import DetailPage from './DetailPage'

/** The pages this shell draws (/vehicle and /engineering have their own, see ./vehicle and ./engineering). */
const PAGE_IDS: DetailPageId[] = ['competition', 'team']

afterEach(() => {
  document.title = ''
  document.head.querySelectorAll('meta[name="description"]').forEach((m) => m.remove())
})

/** Every string in the site's approved copy (./content/copy), at any depth. */
function approved(): string[] {
  const out: string[] = []
  const walk = (v: unknown) => {
    if (typeof v === 'string') out.push(v)
    else if (Array.isArray(v)) v.forEach(walk)
    else if (v && typeof v === 'object') Object.values(v).forEach(walk)
  }
  walk(Object.values(copy))
  return out
}

describe('the detail pages', () => {
  it('each: one shell, the site\'s navbar with the page marked, one h1, the main landmark, the footer, no canvas or video', async () => {
    for (const id of PAGE_IDS) {
      const { container, unmount } = render(<DetailPage id={id} />)
      await act(async () => {})
      expect(container.querySelectorAll('header.nav'), id).toHaveLength(1)
      expect(container.querySelector('[aria-current="page"]')?.getAttribute('href')).toBe(`/${id}`)
      expect(container.querySelectorAll('h1')).toHaveLength(1)
      const h1 = container.querySelector('h1')!
      expect(h1.closest('main')).toBeTruthy()
      expect(h1.tabIndex).toBe(-1) // for the router to focus it, never in the tab order
      expect(container.querySelectorAll('main')).toHaveLength(1)
      expect(container.querySelector('footer.rw-footer')).toBeTruthy()
      expect(container.querySelector('footer')!.closest('main')).toBeNull()
      expect(container.querySelectorAll('canvas, video, iframe')).toHaveLength(0)
      // headings in order: h1, then one h2 per section (each section named by its heading)
      const sections = [...container.querySelectorAll('main section')]
      expect(sections).toHaveLength(PAGES[id].sections.length)
      for (const s of sections) expect(document.getElementById(s.getAttribute('aria-labelledby')!)?.tagName).toBe('H2')
      expect([...container.querySelectorAll('main h1, main h2, main h3')].map((h) => h.tagName)).toEqual(['H1', ...sections.map(() => 'H2')])
      unmount()
    }
  })

  it('set their own title and description, and give the previous ones back', async () => {
    document.title = 'before'
    for (const id of PAGE_IDS) {
      const { unmount } = render(<DetailPage id={id} />)
      await act(async () => {})
      expect(document.title).toBe(`${PAGES[id].label} — RoboSubLA`)
      expect(document.head.querySelector<HTMLMetaElement>('meta[name="description"]')?.content).toBe(PAGES[id].meta.description)
      unmount()
      expect(document.title).toBe('before')
    }
  })

  it('have the asked-for structure, in order', () => {
    const titles = (id: DetailPageId) => PAGES[id].sections.map((s) => s.title)
    expect(titles('competition')).toEqual(['Competition overview', 'Mission environment', 'Preparation and validation', 'The team'])
    expect(titles('team')).toEqual(['Team introduction', 'How students collaborate', 'In figures', 'Join or support'])
    expect(PAGES.competition.sections.at(-1)!.link?.href).toBe('/team')
  })

  it("say only what the site's approved copy says (quoted from it), apart from the Team page's note on joining", () => {
    const ok = approved()
    for (const id of PAGE_IDS) {
      const p = PAGES[id]
      const said = [p.title.join(' '), p.lead, p.meta.description, ...p.sections.flatMap((s) => [...(s.text ?? []), ...(s.link ? [s.link.label] : [])])]
      for (const text of said) {
        if (id === 'team' && text.startsWith('Ways to join')) continue
        const quoted = ok.some((a) => a === text || text.includes(a) || a.replace(/\s+/g, ' ') === text)
          || text.split(/(?<=\.) /).every((sentence) => ok.some((a) => a.includes(sentence) || sentence === a))
        expect(quoted, `${id}: "${text}"`).toBe(true)
      }
      for (const s of p.sections) {
        for (const f of s.figures ?? []) expect(copy.CHAPTERS.find((c) => c.id === 'team')!.stats).toContainEqual(f)
      }
    }
  })

  it('invent nothing: no roster, contact details, results, sponsors or placeholders', async () => {
    for (const id of PAGE_IDS) {
      const { container, unmount } = render(<DetailPage id={id} />)
      await act(async () => {})
      const text = container.textContent ?? ''
      expect(text, id).not.toMatch(/lorem|ipsum|TODO|TBD|@|sponsor|award|place[ds]? |winner|\b(19|20)\d\d\b|\bkg\b|\bmeters?\b|\bmph\b/i)
      expect(container.querySelectorAll('a[href^="mailto:"], a[href^="tel:"], form, input')).toHaveLength(0)
      // every link is the site's (or the university's, in the footer)
      for (const a of container.querySelectorAll('a')) expect(a.getAttribute('href')).toMatch(/^(\/|#top$|https:\/\/www\.calstatela\.edu\/$)/)
      unmount()
    }
  })

  it("show the vehicle only as renders of its own model, each described (or marked decorative), sized and in the site's files", async () => {
    for (const id of PAGE_IDS) {
      const { container, unmount } = render(<DetailPage id={id} />)
      await act(async () => {})
      const imgs = [...container.querySelectorAll('img')]
      expect(imgs.length, id).toBeGreaterThanOrEqual(3)
      for (const img of imgs) {
        const src = img.getAttribute('src')!
        expect(src).toMatch(/^\/media\/detail\/sub-[a-z-]+\.webp$/)
        expect(fs.existsSync(path.resolve(__dirname, '../../../public', src.slice(1))), src).toBe(true)
        expect(Number(img.getAttribute('width'))).toBeGreaterThan(0)
        expect(Number(img.getAttribute('height'))).toBeGreaterThan(0)
        // described, unless it only repeats a link's words (the next page's picture)
        if (img.closest('.dp-next')) expect(img.getAttribute('alt')).toBe('')
        else expect(img.getAttribute('alt')!.length, src).toBeGreaterThan(20)
      }
      // the heading's picture loads first; the rest as they come near
      const hero = container.querySelector('.dp-hero img')!
      expect(hero.getAttribute('loading')).toBe('eager')
      for (const img of imgs.filter((i) => i !== hero)) expect(img.getAttribute('loading')).toBe('lazy')
      // the way on: the next page, in the navbar's order (the last back to the first)
      const next = ALL_PAGE_IDS[(ALL_PAGE_IDS.indexOf(id) + 1) % ALL_PAGE_IDS.length]
      expect(container.querySelector('.dp-next a')!.getAttribute('href')).toBe(`/${next}`)
      unmount()
    }
  })

  it('stack to one column below 900px, with nothing pinned or moving, and keep a visible focus for keyboard users only', () => {
    const css = fs.readFileSync(path.resolve(__dirname, 'detail.css'), 'utf8')
    expect(css).not.toMatch(/position:\s*(sticky|fixed)|animation|transition/)
    const mobile = css.slice(css.indexOf('@media (max-width: 899px)'))
    expect(mobile).toMatch(/\.dp-section__head, \.dp-section__body \{ grid-column: 1 \/ -1; \}/)
    expect(css).toMatch(/\.dp-hero__title:focus \{ outline: none; \}/)
    expect(css).toMatch(/\.dp-hero__title:focus-visible \{ outline: 2px solid/)
    const global = fs.readFileSync(path.resolve(__dirname, '../../styles/global.css'), 'utf8')
    expect(global).toMatch(/\.nav__links a\[aria-current='page'\] \{[^}]*text-decoration: underline/)
  })
})
