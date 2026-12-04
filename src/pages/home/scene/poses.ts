import { Euler, Quaternion, Vector3 } from 'three'

/**
 * The five approved compositions, read from the final render (frames 30, 158, 263, 384 and 448): where the sub's
 * centre sits on screen, how big it is, which way it faces and which side keeps clear for text.
 * The whole sub stays on screen (the render crops Stages 4 and 5 at the edge; here they are nudged in).
 * Angles in degrees; the model's front is +X and up is +Y (glTF axes), the camera looks down −Z.
 * yaw turns about +Y (π = front pointing left), pitch lifts the nose, roll turns about the long axis.
 */
export type Side = 'left' | 'right'

export interface StagePose {
  id: string
  label: string
  textSide: Side
  /** centre of the sub's silhouette, fraction of the viewport from the top-left */
  screen: { x: number; y: number }
  /** the silhouette's width ('w') or height ('h') as a fraction of the viewport */
  size: { axis: 'w' | 'h'; value: number }
  yaw: number
  pitch: number
  roll: number
  /** camera elevation, degrees: the whole sub tipped about the screen's horizontal axis (negative = seen from below) */
  tilt: number
  camera: { fov: number; dist: number }
  /** background gradient, top and bottom */
  sky: [string, string]
  /** 0 = daylight, 1 = deep water */
  depth: number
  /** 0–1 glow of the headlight lenses */
  lamps: number
}

export const STAGES: readonly StagePose[] = [
  {
    id: 'surface', label: 'Stage 1 · Surface', textSide: 'left',
    screen: { x: 0.74, y: 0.36 }, size: { axis: 'w', value: 0.47 },
    yaw: 180 + 40, pitch: 0, roll: 0, tilt: -9, camera: { fov: 24, dist: 8 },
    sky: ['#8cc0ea', '#eef3f1'], depth: 0, lamps: 0,
  },
  {
    id: 'navigation', label: 'Stage 2 · Navigation', textSide: 'right',
    screen: { x: 0.3, y: 0.53 }, size: { axis: 'w', value: 0.48 },
    yaw: 360 - 15, pitch: -2, roll: 0, tilt: -14, camera: { fov: 26, dist: 8 },
    sky: ['#3f7fb8', '#0f4c8c'], depth: 0.35, lamps: 0,
  },
  {
    id: 'vehicle', label: 'Stage 3 · Vehicle', textSide: 'left',
    screen: { x: 0.73, y: 0.52 }, size: { axis: 'w', value: 0.47 },
    yaw: 180 + 12, pitch: 0, roll: 0, tilt: -14, camera: { fov: 26, dist: 8 },
    sky: ['#1d4b7d', '#0a2a55'], depth: 0.6, lamps: 0,
  },
  {
    id: 'deep-water', label: 'Stage 4 · Deep water', textSide: 'right',
    screen: { x: 0.26, y: 0.7 }, size: { axis: 'w', value: 0.42 },
    yaw: 360 - 18, pitch: 4, roll: 0, tilt: -4, camera: { fov: 28, dist: 8 },
    sky: ['#0a1a33', '#02060e'], depth: 1, lamps: 1,
  },
  {
    id: 'team', label: 'Stage 5 · Team', textSide: 'left',
    screen: { x: 0.665, y: 0.64 }, size: { axis: 'h', value: 0.58 },
    // nose up, underside toward the camera
    yaw: 270, pitch: 90, roll: 0, tilt: 0, camera: { fov: 28, dist: 8 },
    sky: ['#06101f', '#010306'], depth: 1, lamps: 0,
  },
]

const RAD = Math.PI / 180

const X_AXIS = new Vector3(1, 0, 0)

/** three.js Euler order 'YZX' (roll about the long axis first, then pitch, then yaw), then the camera tilt about X. */
export function poseQuaternion(s: Pick<StagePose, 'yaw' | 'pitch' | 'roll' | 'tilt'>, out = new Quaternion()) {
  out.setFromEuler(new Euler(s.roll * RAD, s.yaw * RAD, s.pitch * RAD, 'YZX'))
  return out.premultiply(new Quaternion().setFromAxisAngle(X_AXIS, s.tilt * RAD))
}

const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)))
  return t * t * (3 - 2 * t)
}

/** Share of each stage-to-stage scroll segment held at each end. */
const HOLD = 0.18

/** Scroll progress (0–1) → the two neighbouring stages and how far between them (eased, with holds). */
export function stageBlend(progress: number) {
  const n = STAGES.length - 1
  const seg = Math.min(Math.max(progress, 0), 1) * n
  const from = Math.min(Math.floor(seg), n - 1)
  return { from, to: from + 1, t: smooth(HOLD, 1 - HOLD, seg - from) }
}

export interface ViewCamera {
  fov: number
  dist: number
  aspect: number
}

/**
 * World position (on the z = 0 plane) and uniform scale that put the silhouette `points` (model space), turned by
 * `q`, centred on `screen` with the requested size. Orthographic at the plane's distance: close enough for a narrow
 * lens, and exact for the centre.
 */
export function placeInView(
  points: readonly Vector3[],
  q: Quaternion,
  cam: ViewCamera,
  screen: { x: number; y: number },
  size: { axis: 'w' | 'h'; value: number },
) {
  const v = new Vector3()
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity
  for (const p of points) {
    v.copy(p).applyQuaternion(q)
    x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x)
    y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y)
  }
  const halfH = cam.dist * Math.tan((cam.fov * RAD) / 2)
  const halfW = halfH * cam.aspect
  const scale = size.axis === 'w' ? (size.value * 2 * halfW) / (x1 - x0) : (size.value * 2 * halfH) / (y1 - y0)
  return {
    x: (screen.x * 2 - 1) * halfW - ((x0 + x1) / 2) * scale,
    y: (1 - screen.y * 2) * halfH - ((y0 + y1) / 2) * scale,
    scale,
  }
}

/**
 * Continuous idle motion, independent of scrolling: a slow bob and drift (model units, the sub is ~1 long) and a
 * gentle roll and pitch (radians). Incommensurate frequencies so it never visibly repeats.
 */
export function hover(t: number) {
  return {
    x: 0.006 * Math.sin(t * 0.31),
    y: 0.012 * Math.sin(t * 0.9) + 0.004 * Math.sin(t * 2.1 + 1),
    roll: 1.1 * RAD * Math.sin(t * 0.7 + 0.5),
    pitch: 0.6 * RAD * Math.sin(t * 0.53 + 2),
  }
}
