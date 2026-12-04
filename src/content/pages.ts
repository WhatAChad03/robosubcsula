// Every detail page's name, place in the site's order and document title (/vehicle, /engineering, /competition, /team),
// and the full content of the two pages drawn by the shared layout (pages/detail/DetailPage.tsx: Competition and
// Team). Vehicle and Engineering have their own layouts and content (pages/vehicle, pages/engineering).
// The shared pages are built only from the site's approved copy (./copy), quoted from it rather than restated, so they
// say nothing the homepage does not. Where a section has little to say yet, it says only what is verified.
// TODO(content): facts still missing from the team (competition history and results, team roster, how to join or
// support); add them here once the team confirms them.
import { BEYOND, CHAPTERS, HERO, PAGE_IDS, type PageId, PROGRAM, type Stat } from './copy'
import { type Media, MEDIA } from './media'

/**
 * How a section is laid out: its heading beside its words (`text`); its words set large (`statement`); beside a
 * picture (`split`, picture on the right; `split-reverse`, on the left); over a picture across the page (`wide`); its
 * figures set large (`figures`).
 */
export type Layout = 'text' | 'statement' | 'split' | 'split-reverse' | 'wide' | 'figures'

export interface PageSection {
  id: string
  title: string
  layout?: Layout
  /** its picture (split, wide) */
  media?: Media
  /** paragraphs */
  text?: readonly string[]
  /** figures, as on the homepage's Team stage */
  figures?: readonly Stat[]
  /** a link onward to another page */
  link?: { label: string; href: string }
}

/** What every detail page has. */
export interface PageInfo {
  id: PageId
  /** the page's number in the site's index (as on the homepage's program index) */
  index: string
  label: string
  /** the document's title and description */
  meta: { title: string; description: string }
  /** the vehicle render the previous page's "Next" link shows */
  heroMedia: Media
}

/** A page drawn by the shared layout: its heading, lead and sections too. */
export interface DetailPageContent extends PageInfo {
  /** the page's heading, in its lines */
  title: readonly string[]
  lead: string
  sections: readonly PageSection[]
}

/** The pages the shared layout draws. */
export type DetailPageId = 'competition' | 'team'

const chapter = (id: string) => CHAPTERS.find((c) => c.id === id)!
const item = (title: string) => PROGRAM.items.find((i) => i.title === title)!
const column = (title: string) => BEYOND.columns.find((c) => c.title === title)!

export const PAGES: Record<'vehicle' | 'engineering', PageInfo> & Record<DetailPageId, DetailPageContent> = {
  // (Vehicle and Engineering lay out their own content: see pages/vehicle and pages/engineering)
  vehicle: {
    id: 'vehicle',
    index: '01',
    label: 'Vehicle',
    meta: { title: 'Vehicle — RoboSubLA', description: chapter('vehicle').body },
    heroMedia: MEDIA.frontThreeQuarter,
  },
  engineering: {
    id: 'engineering',
    index: '02',
    label: 'Engineering',
    meta: { title: 'Engineering — RoboSubLA', description: BEYOND.body },
    heroMedia: MEDIA.lowAngle,
  },
  competition: {
    id: 'competition',
    index: '03',
    label: 'Competition',
    meta: { title: 'Competition — RoboSubLA', description: `${item('Competition').body} ${HERO.body}` },
    title: chapter('competition').title,
    lead: item('Competition').body,
    heroMedia: MEDIA.lowAngle,
    sections: [
      { id: 'overview', title: 'Competition overview', layout: 'statement', text: [HERO.body] },
      { id: 'environment', title: 'Mission environment', layout: 'wide', media: MEDIA.rearThreeQuarter, text: [chapter('competition').body] },
      { id: 'preparation', title: 'Preparation and validation', layout: 'split-reverse', media: MEDIA.top, text: [column('Validate').body] },
      { id: 'team', title: 'The team', link: { label: chapter('team').cta.label, href: '/team' } },
    ],
  },
  team: {
    id: 'team',
    index: '04',
    label: 'Team',
    meta: { title: 'Team — RoboSubLA', description: `${chapter('team').title.join(' ')} ${chapter('team').body}` },
    title: ['Built by students.', 'Driven by purpose.'],
    lead: item('Team').body,
    heroMedia: MEDIA.rearThreeQuarter,
    sections: [
      { id: 'introduction', title: 'Team introduction', layout: 'statement', text: [HERO.body] },
      { id: 'collaboration', title: 'How students collaborate', layout: 'split', media: MEDIA.thruster, text: [chapter('team').body] },
      { id: 'figures', title: 'In figures', layout: 'figures', figures: chapter('team').stats },
      // TODO(content): how to join and support the team (no contact details until the team confirms them)
      { id: 'join', title: 'Join or support', text: ['Ways to join and support RoboSubLA will be listed here once the team confirms them.'] },
    ],
  },
}

/** The page after each (the last leads back to the first), for the link at each page's end. */
export function nextPage(id: PageId): PageInfo {
  return PAGES[PAGE_IDS[(PAGE_IDS.indexOf(id) + 1) % PAGE_IDS.length]]
}
