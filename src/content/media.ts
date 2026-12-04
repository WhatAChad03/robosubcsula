// Pictures shared across pages. The detail pages' pictures are renders of the vehicle's own 3D model
// (public/models/wailord-web-clean.glb, with the homepage's finishes); each is a real view of the model, not an
// illustration. (The Vehicle and Engineering pages list their own media in pages/vehicle and pages/engineering.)

export interface Media {
  src: string
  alt: string
  /** the file's own size (for the page's layout before it loads) */
  w: number
  h: number
}

const m = (name: string, w: number, h: number, alt: string): Media => ({ src: `/media/detail/${name}.webp`, alt, w, h })

export const MEDIA = {
  frontThreeQuarter: m('sub-front-three-quarter', 1890, 1057, 'The Wailord vehicle from the front, three-quarter view: its blue bulkhead frames, pressure housings and black thrusters.'),
  rearThreeQuarter: m('sub-rear-three-quarter', 1748, 760, 'The Wailord vehicle from above and behind, its housings running the length of the frame.'),
  lowAngle: m('sub-low-angle', 1805, 738, 'The Wailord vehicle seen from below, front end first.'),
  top: m('sub-top', 1435, 1050, 'The Wailord vehicle from directly above, with its eight thrusters around the frame.'),
  thruster: m('sub-thruster-detail', 1600, 1600, 'Close-up of one of the vehicle’s ducted thrusters on the blue frame.'),
} as const

/**
 * The homepage's poster: the first frame of the rendered dive (1920×1080). The static homepage (small screens, reduced
 * motion, no WebGL) opens on it, and it is the homepage's loading background before its code arrives.
 */
export const HOME_POSTER = { src: '/media/wailord-scroll-poster.webp', w: 1920, h: 1080 } as const
