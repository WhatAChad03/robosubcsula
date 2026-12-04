// /engineering's content: the three disciplines and where their work meets, from what the team's own material shows.
// Here: the pictures, the chapter list, the opening's words and frames, each chapter's steps and hotspots, and the
// Integration map. Elsewhere: the opening's pacing (timeline.ts), the chapters' headings and paragraphs
// (Chapters.tsx, Integration.tsx).
//
// Evidence (see docs/vehicle/evidence.md): the team's CAD render (references/robosub-cad-reference.png) and a workshop
// photo of the built vehicle (references/robosub-real-photo.jpg), both shown here, cropped only
// (tools/engineering-media/prepare.py); the site's approved copy (../../content/copy), which names the disciplines
// (mechanical design, electronics, controls, autonomy, computer vision) and the stages (design, integrate, validate).
// The opening's frames are renders of the 3D model, an AI reconstruction (tools/vehicle-renders sequence.mjs); its
// water is generated and illustrative (tools/engineering-media). Nothing here names a part number, material, sensor
// (but the front camera the approved copy names), framework or figure the team has not given: the electronics are
// described only by where they sit and what they connect, the software only by the roles the approved copy names.
import type { Media } from '../../content/media'
import { VEHICLE_MEDIA } from '../vehicle/vehicle'

export const ENGINEERING_MEDIA = {
  cad: {
    src: '/media/engineering/cad-design.webp',
    w: 660,
    h: 470,
    alt: 'The team’s CAD render of Wailord from above: a blue frame of bulkheads and rails, three white pressure housings, connectors on one end cap and eight thrusters around the outside.',
  },
  /** the opening's background: generated, illustrative (tools/engineering-media/generation.json), no vehicle in it */
  waterPoster: {
    src: '/media/engineering/deep-loop-poster.webp',
    w: 1280,
    h: 548,
    alt: '',
  },
  workshop: {
    src: '/media/engineering/workshop.webp',
    w: 1066,
    h: 570,
    alt: 'Wailord on stands in the team’s workshop: a circuit board inside the large clear housing, connectors on its black end cap, and cables running along the rails to the thrusters.',
  },
  water: VEHICLE_MEDIA.water,
} as const satisfies Record<string, Media>

/** The page's chapters, in order (the chapter bar's links and each chapter's number). */
export const CHAPTERS = [
  { id: 'mechanical', n: '01', label: 'Mechanical' },
  { id: 'electrical', n: '02', label: 'Electrical' },
  { id: 'software', n: '03', label: 'Software & autonomy' },
  { id: 'integration', n: '04', label: 'Integration' },
] as const
export type ChapterId = (typeof CHAPTERS)[number]['id']

/**
 * The pinned opening: rendered frames of the camera moving between four held views of the model (tools/vehicle-renders
 * sequence.mjs / sequence.py, public/media/engineering/sequence), the parts each discipline shapes lit at its hold.
 * Must match the sequence's manifest.json (a test checks).
 */
export const SEQUENCE = {
  path: '/media/engineering/sequence',
  frames: 73,
  framesPerMove: 24,
  size: [1600, 900] as const,
}
export const frameSrc = (i: number) => `${SEQUENCE.path}/f${String(i).padStart(3, '0')}.webp`

/** The opening's beats after the heading: what each discipline does, what is lit while it is shown. */
export const BEATS = [
  {
    id: 'mechanical', n: '01', label: 'Mechanical', title: 'Shape and structure.',
    text: 'The frame, the pressure housings it carries and the mounts for eight thrusters.',
    lit: 'Lit: the bulkheads and rails',
  },
  {
    id: 'electrical', n: '02', label: 'Electrical', title: 'Power and signal.',
    text: 'Electronics in the large housing, wired out through its end cap to the thrusters.',
    lit: 'Lit: the pressure housings and end cap',
  },
  {
    id: 'software', n: '03', label: 'Software & autonomy', title: 'Sense, decide, act.',
    text: 'Computer vision, autonomy and controls decide how hard each thruster runs.',
    lit: 'Lit: the eight thrusters it commands',
  },
] as const

/**
 * Chapter 01, step by step beside the team's CAD render (ENGINEERING_MEDIA.cad): what the mechanical work decides, and
 * where on the render each step's hotspots go, as [left, top] fractions of the picture (0-1). The last step swaps the
 * render for the workshop photo. See hotspotBox in Chapters.tsx for why they stay on their parts.
 */
export const MECHANICAL = [
  {
    name: 'Frame', points: [[0.47, 0.355], [0.385, 0.48], [0.69, 0.62]],
    text: 'Bulkheads joined by rails along the vehicle. They hold the pressure housings in line and carry every thruster mount.',
  },
  {
    name: 'Pressure housings', points: [[0.34, 0.16], [0.47, 0.6], [0.6, 0.55], [0.42, 0.31]],
    text: 'The dry space inside the vehicle. The electronics live here, and the end caps are where cables pass in and out.',
  },
  {
    name: 'Thruster mounts', points: [[0.33, 0.62], [0.37, 0.81], [0.22, 0.24], [0.7, 0.47], [0.78, 0.58], [0.49, 0.16]],
    text: 'Four thrusters point down, four sit at the corners at an angle. That layout is what the control software works with.',
  },
  {
    name: 'From design to build', points: [],
    text: 'The build follows the design: the same bulkheads, housings and thruster layout, now wired and on its stands in the workshop.',
  },
] as const

/**
 * Chapter 02, step by step over the workshop photo (ENGINEERING_MEDIA.workshop): each numbered callout, where it is
 * ([left, top] fractions of the photo, 0-1) and how close the photo goes for that step (its zoom, 1 = the whole photo).
 */
export const PHOTO_NOTES = [
  {
    n: 1, label: 'Electronics inside the large housing', at: [0.2, 0.33], zoom: 1.9,
    text: 'The electronics sit in the large clear housing, the vehicle’s dry space.',
  },
  {
    n: 2, label: 'Connectors through the end cap', at: [0.385, 0.33], zoom: 2.1,
    text: 'Connectors in the housing’s black end cap are where cables leave it.',
  },
  {
    n: 3, label: 'Cables along the rails to the thrusters', at: [0.575, 0.425], zoom: 1.6,
    text: 'Cables run along the rails to each thruster, so the software’s commands can reach them.',
  },
] as const

/** Chapter 03: the roles the approved copy names, as one conceptual loop (not the software's actual structure). */
export const LOOP = [
  {
    name: 'Computer vision', text: 'Reads the scene around the vehicle.',
    more: 'Turns what the front camera sees into something the vehicle can act on.',
  },
  {
    name: 'Autonomy', text: 'Chooses what to do next.',
    more: 'Decides what the vehicle should do next, with no one at the controls.',
  },
  {
    name: 'Controls', text: 'Works out how hard each thruster runs.',
    more: 'Turns that decision into how hard each of the eight thrusters runs.',
  },
  {
    name: 'Thrusters', text: 'Move the vehicle, and the scene changes.',
    more: 'The commands reach the thrusters through the electronics. The vehicle moves, the view changes, and the loop starts again.',
  },
] as const

/** Chapter 04: the vehicle's parts as a map of what depends on what. */
export type DisciplineId = 'mechanical' | 'electrical' | 'software'
export type NodeId = 'software' | 'electronics' | 'thrusters' | 'housings' | 'frame'

/** each part, where it sits on the map (left, top as fractions of the map's inset field: its corners and edges) */
export const NODES: readonly { id: NodeId; label: string; at: readonly [number, number] }[] = [
  { id: 'software', label: 'Software', at: [0, 0] },
  { id: 'electronics', label: 'Electronics', at: [0.5, 0] },
  { id: 'thrusters', label: 'Thrusters', at: [1, 0] },
  { id: 'housings', label: 'Pressure housings', at: [0.5, 1] },
  { id: 'frame', label: 'Frame', at: [1, 1] },
]

/** each connection, as the team's photo and CAD render show it */
export const LINKS: readonly { n: number; from: NodeId; to: NodeId; text: string }[] = [
  { n: 1, from: 'software', to: 'electronics', text: 'The software runs on the onboard electronics and sends its commands through them.' },
  { n: 2, from: 'electronics', to: 'thrusters', text: 'Cables run from the end-cap connectors to each thruster.' },
  { n: 3, from: 'electronics', to: 'housings', text: 'The large housing keeps the electronics dry.' },
  { n: 4, from: 'housings', to: 'frame', text: 'The bulkheads hold the housings in line.' },
  { n: 5, from: 'thrusters', to: 'frame', text: 'The thrusters mount around the frame.' },
]

/**
 * each discipline's part of the map: the parts it shapes or works through, and the connections it is responsible for
 * (software reaches the thrusters only through the electronics, so its path lights all three)
 */
export const DISCIPLINES: readonly { id: DisciplineId; n: string; label: string; nodes: readonly NodeId[]; links: readonly number[]; text: string }[] = [
  {
    id: 'mechanical', n: '01', label: 'Mechanical', nodes: ['frame', 'housings', 'thrusters'], links: [3, 4, 5],
    text: 'Sets where everything sits: it holds the housings, places the thrusters and gives the electronics a dry space.',
  },
  {
    id: 'electrical', n: '02', label: 'Electrical', nodes: ['electronics'], links: [1, 2, 3],
    text: 'Connects everything: its electronics sit in the large housing, and its cables reach every thruster.',
  },
  {
    id: 'software', n: '03', label: 'Software & autonomy', nodes: ['software', 'electronics', 'thrusters'], links: [1, 2],
    text: 'Decides how the vehicle moves, and reaches the thrusters through the electronics.',
  },
]

/** The one-column layout's breakpoint (as in engineering.css): a shorter opening, and a lower reading line for the steps. */
export const NARROW = '(max-width: 899px)'
