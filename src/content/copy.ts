// The site's shared copy: the homepage's words, the navbar and footer, and the lines the detail pages quote.
// Follows the approved mockup (docs/design/site-mockup.webp).

/** The site's four detail pages, by their address (/vehicle …). */
export const PAGE_IDS = ['vehicle', 'engineering', 'competition', 'team'] as const
export type PageId = (typeof PAGE_IDS)[number]

/** The navbar (every page's, see components/Nav) and the footer: the four detail pages. */
export const NAV_LINKS: readonly { id: PageId; label: string; href: string }[] = [
  { id: 'vehicle', label: 'Vehicle', href: '/vehicle' },
  { id: 'engineering', label: 'Engineering', href: '/engineering' },
  { id: 'competition', label: 'Competition', href: '/competition' },
  { id: 'team', label: 'Team', href: '/team' },
]

export const HERO = {
  eyebrow: 'Cal State LA • RoboSub competition team',
  title: ['Engineering', 'autonomy beneath', 'the surface.'],
  body: 'RoboSubLA designs, builds and tests autonomous underwater vehicles at Cal State LA.',
  primary: { label: 'Explore the vehicle', href: '/vehicle' },
  secondary: { label: 'Our engineering', href: '/engineering' },
  scrollCue: 'Scroll to dive',
} as const

export interface Stat {
  value: string
  label: string
}

export interface Chapter {
  id: string
  index: string
  kicker: string
  title: string[]
  body: string
  cta: { label: string; href: string }
  /** Which side the text sits on; the sub takes the other side (see WATER_STAGES in pages/home/scene/dive.ts). */
  side: 'left' | 'right'
  stats?: Stat[]
}

export const CHAPTERS: Chapter[] = [
  {
    id: 'vehicle',
    index: '01',
    kicker: 'The vehicle',
    title: ['Designed.', 'Built.', 'Tested.'],
    body: 'A student-built autonomous vehicle shaped by iteration, integration and time in the water.',
    cta: { label: 'Explore the systems', href: '/vehicle' },
    side: 'right',
  },
  {
    id: 'engineering',
    index: '02',
    kicker: 'Integration',
    title: ['Control', 'in every', 'direction.'],
    body: 'Mechanical, electrical and software systems work together through every stage of the dive.',
    cta: { label: 'How we build', href: '/engineering' },
    side: 'left',
  },
  {
    id: 'competition',
    index: '03',
    kicker: 'Deep water',
    title: ['When visibility', 'ends, autonomy', 'begins.'],
    body: 'The front camera and lights reveal the path ahead as the vehicle moves through deep water.',
    cta: { label: 'See the mission', href: '/competition' },
    side: 'right',
  },
  {
    id: 'team',
    index: '04',
    kicker: 'The team',
    title: ['Built by', 'students.', 'Driven by purpose.'],
    body: 'Wailord is the result of students designing, fabricating, programming and testing one system together.',
    cta: { label: 'Meet the team', href: '/team' },
    side: 'left',
    stats: [
      { value: '08', label: 'Thrusters' },
      { value: '03', label: 'Core systems' },
      { value: '01', label: 'Autonomous vehicle' },
    ],
  },
]

/** The page after the dive: the pale section that rises over the settled Team stage. No CTA until its pages exist. */
export const BEYOND = {
  eyebrow: 'Beyond the waterline',
  title: ['The work', 'behind the dive.'],
  body: 'Mechanical design, electronics, controls, autonomy and computer vision converge in one student-built autonomous platform developed at Cal State LA.',
  /** the three stages of the work, under the headline */
  columns: [
    { title: 'Design', body: 'Mechanical and electrical systems shaped around the mission.' },
    { title: 'Integrate', body: 'Hardware and software brought together as one vehicle.' },
    { title: 'Validate', body: 'Simulation, iteration and system-level checks refine the build.' },
  ],
} as const

/**
 * After Beyond the waterline: the program index, introducing the four destination pages. Plain content for now (no
 * links): each row becomes a link when its page exists.
 */
export const PROGRAM = {
  eyebrow: 'Explore RoboSubLA',
  intro: 'The dive is only the beginning. Discover the vehicle, the systems, the competition and the people behind RoboSubLA.',
  items: [
    { index: '01', title: 'Vehicle', body: 'The autonomous platform beneath the mission.' },
    { index: '02', title: 'Engineering', body: 'Mechanical, electrical and software systems working as one.' },
    { index: '03', title: 'Competition', body: 'The challenges that turn engineering into performance.' },
    { index: '04', title: 'Team', body: 'The students building what comes next.' },
  ],
} as const

/**
 * Every page's ending: the wordmark, the line, the site's pages and the university's. No contact details until
 * confirmed. "Back to top" is the page's own top (the homepage's Hero, a detail page's heading).
 */
export const FOOTER = {
  line: 'Built by students. Driven by purpose.',
  links: NAV_LINKS,
  top: { label: 'Back to top', href: '#top' },
  university: { label: 'Cal State LA', href: 'https://www.calstatela.edu/' },
  copyright: '© RoboSubLA · California State University, Los Angeles',
} as const
