// The Vehicle page's facts and pictures, kept to what the project's evidence supports (docs/vehicle/evidence.md has
// the full audit, with sources and confidence):
// - counts that the team's CAD render (references/robosub-cad-reference.png) and the workshop photo of the built
//   vehicle (references/robosub-real-photo.jpg) both show: 8 thrusters, 3 pressure housings (one large, two smaller
//   side by side), 4 bulkhead plates
// - the thruster layout (1-4 vertical, 5-8 level at the corners) and every position below: the 3D model
//   (public/models/wailord-web-clean.glb), an AI reconstruction (Tripo) at a normalized scale, not engineering CAD, so
//   no dimension, angle or mass is taken from it for the page
// - the name, the school and the competition: the site's copy (src/content/copy.ts)
// Dimensions, mass, depth rating, speed, endurance, power, computing and sensors are not documented: none is shown.

import type { Media } from '../../content/media'

export interface Spec {
  label: string
  value: string
  detail?: string
}

export const SPECS: readonly Spec[] = [
  { label: 'Thrusters', value: '8', detail: '4 vertical, 4 angled horizontal' },
  { label: 'Pressure housings', value: '3', detail: 'One large, two smaller side by side' },
  { label: 'Bulkheads', value: '4', detail: 'Joined by longitudinal rails' },
]

const pic = (name: string, w: number, h: number, alt: string): Media => ({ src: `/media/vehicle/${name}.webp`, w, h, alt })

/**
 * Renders of the 3D model (a visualization, not the built vehicle: the page says so once, under the heading), in one
 * material treatment read from the workshop photo: light-grey bulkhead plates, clear acrylic housing walls with dark end
 * caps, black rails, black ducted thrusters with blue propellers. Provisional, as no build documentation confirms them.
 * Made with tools/vehicle-renders. (And one illustrative background, generated, with no vehicle in it.)
 */
export const VEHICLE_MEDIA = {
  hero: pic('wailord-hero', 2200, 1228, 'Wailord, front three-quarter view: light-grey bulkhead plates, clear pressure housings, black rails and eight black thrusters with blue propellers.'),
  exploded: pic('wailord-exploded', 1770, 1165, 'Wailord pulled apart into its bulkhead frames, pressure housings, end cap, rails and thrusters.'),
  top: pic('wailord-top', 1535, 1150, 'Wailord from directly above, front to the right, its eight thrusters around the frame.'),
  // (not on the page since the frame section joined Physical architecture; kept for later use)
  water: pic('deep-water-illustrative', 2000, 857, ''),
} as const

export type PartId = 'frame' | 'cylinder' | 'cap' | 'rod' | 'thruster'

export interface Part {
  id: PartId
  label: string
  text: string
  /** where its label points, on the exploded picture (fractions of its width and height; on the part itself) */
  at: readonly [number, number]
  /** which side of its point its name sits on the picture (so no two names meet) */
  side: 'left' | 'right'
  /** the part alone, in the exploded picture's frame, for lighting it up */
  highlight: string
}

const part = (id: PartId, label: string, text: string, at: readonly [number, number], side: 'left' | 'right'): Part => ({ id, label, text, at, side, highlight: `/media/vehicle/wailord-exploded-${id}.webp` })

export const PARTS: readonly Part[] = [
  part('frame', 'Bulkhead frames', 'The structural plates. They hold the housings in line and carry the rails.', [0.6169, 0.5348], 'right'),
  part('cylinder', 'Pressure housings', 'Sealed cylinders that keep the electronics dry.', [0.367, 0.17], 'right'),
  part('cap', 'End cap', 'Bolted over the end of the large housing.', [0.8153, 0.2652], 'left'),
  part('rod', 'Rails', 'Run the length of the vehicle and tie the bulkheads together.', [0.435, 0.5742], 'left'),
  part('thruster', 'Thrusters', 'Ducted thrusters mounted around the outside. See Propulsion, below.', [0.16, 0.51], 'right'),
]

export type Vec3 = readonly [number, number, number]

export interface Thruster {
  id: number
  /** the propeller's centre in the model (x toward the front, y up, z toward the right side: the front cap and both
   * headlights sit at +x, and the model's headlight_R at +z) */
  pos: Vec3
  /** its thrust line, pointing forward (horizontal) or up (vertical) */
  axis: Vec3
  /** where it is on the top view (fractions of its width and height) */
  at: readonly [number, number]
}

// (read from the model: each propeller's world position and its spin axis, the model's local +Y, turned to point
// forward or up so the signs below compare like with like)
const forwardOrUp = (a: Vec3): Vec3 => (Math.abs(a[1]) > 0.5 ? (a[1] < 0 ? [-a[0], -a[1], -a[2]] : a) : a[0] < 0 ? [-a[0], -a[1], -a[2]] : a)
const t = (id: number, pos: Vec3, axis: Vec3, at: readonly [number, number]): Thruster => ({ id, pos, axis: forwardOrUp(axis), at })

export const THRUSTERS: readonly Thruster[] = [
  t(1, [0.23, -0.084, 0.274], [-0.002, -1, 0.008], [0.7066, 0.8263]),
  t(2, [0.23, -0.084, -0.274], [-0.002, -1, -0.003], [0.7066, 0.174]),
  t(3, [-0.226, 0.02, 0.274], [-0.02, -1, -0.002], [0.2985, 0.8287]),
  t(4, [-0.226, 0.02, -0.274], [-0.013, -1, -0.001], [0.2986, 0.1711]),
  t(5, [0.377, -0.071, 0.275], [-0.879, 0.014, 0.477], [0.8381, 0.827]),
  t(6, [0.388, -0.07, -0.269], [0.871, -0.015, 0.49], [0.8474, 0.1805]),
  t(7, [-0.371, 0.064, 0.272], [0.862, -0.001, 0.507], [0.1676, 0.8271]),
  t(8, [-0.37, 0.064, -0.272], [0.854, -0.007, -0.521], [0.168, 0.1726]),
]

export type MotionId = 'surge' | 'sway' | 'yaw' | 'heave' | 'pitch' | 'roll'

export interface Motion {
  id: MotionId
  label: string
  /** what the vehicle does */
  does: string
  /** which way the diagram shows it (each movement goes both ways: the other is every thruster reversed) */
  shown: string
  /** how the drawn example comes about, in the thrusters' terms (what thrusterRoles works out, said plainly) */
  explain: string
  group: 'horizontal' | 'vertical'
}

export const MOTIONS: readonly Motion[] = [
  { id: 'surge', label: 'Surge', does: 'Forward and back', shown: 'Forward', group: 'horizontal',
    explain: 'All four horizontal thrusters push forward along their angled lines. Their sideways pushes cancel out.' },
  { id: 'sway', label: 'Sway', does: 'Side to side', shown: 'To the right', group: 'horizontal',
    explain: 'All four push toward the right: two angled forward, two angled back, so their forward and backward pushes cancel out.' },
  { id: 'yaw', label: 'Yaw', does: 'Turn in place', shown: 'Turning left', group: 'horizontal',
    explain: 'The right-side pair pushes forward while the left-side pair pushes back, turning the vehicle in place.' },
  { id: 'heave', label: 'Heave', does: 'Up and down', shown: 'Up', group: 'vertical',
    explain: 'All four vertical thrusters push up together.' },
  { id: 'pitch', label: 'Pitch', does: 'Nose up and down', shown: 'Nose up', group: 'vertical',
    explain: 'The front pair pushes up while the rear pair pushes down, tipping the nose up.' },
  { id: 'roll', label: 'Roll', does: 'Tilt side to side', shown: 'Rolling right', group: 'vertical',
    explain: 'The left pair pushes up while the right pair pushes down, rolling the vehicle to the right.' },
]

const vertical = (th: Thruster) => Math.abs(th.axis[1]) > 0.5
const sign = (v: number) => (Math.abs(v) < 1e-3 ? 0 : v > 0 ? 1 : -1)

/**
 * Which thrusters a motion uses and which way each pushes along its thrust line (1 along it, -1 against, 0 idle):
 * the force or turning effect each one has in that direction, from where it sits and how it points. Geometry only,
 * to show what the layout makes possible; how hard each one runs is the control software's business.
 */
export function thrusterRoles(motion: MotionId): { id: number; sign: -1 | 0 | 1 }[] {
  return THRUSTERS.map((th) => {
    const [x, y, z] = th.pos
    const [ax, ay, az] = th.axis
    let v = 0
    if (vertical(th)) {
      if (motion === 'heave') v = ay
      else if (motion === 'pitch') v = x * ay - y * ax // turning about the side-to-side axis
      else if (motion === 'roll') v = y * az - z * ay // turning about the long axis
    } else {
      if (motion === 'surge') v = ax
      else if (motion === 'sway') v = az
      else if (motion === 'yaw') v = z * ax - x * az // turning about the vertical axis
    }
    return { id: th.id, sign: sign(v) as -1 | 0 | 1 }
  })
}
