import { Euler, type PerspectiveCamera, Quaternion, Vector3 } from 'three'
import { placeInView, poseQuaternion, STAGES, stageBlend, type StagePose } from './poses'

/**
 * World-space staging for the homepage's dive. The approved compositions (./poses) are defined relative
 * to the camera; here they are placed in a world with a fixed ocean at y = 0 (metres, +Y up), with the sub at its
 * true size (scale 1): each stage's camera-relative layout is scaled about the camera so the sub stays 1:1, which
 * leaves the picture unchanged.
 *
 * The camera never moves sideways or turns; it only rises and sinks (and pitches a little at the surface). The sub
 * moves around it, so the ocean stays put in world space.
 */

/** Camera height above the mean water level in each stage (negative = below the surface). */
export const CAMERA_Y = [0.15, -1.7, -3.7, -14, -20] as const
/** Hero: screen gap between the sub's lowest point (bottom of its hover) and the water right under it, px. */
export const HERO_GAP_PX = 8
/** The extremes of hover() (./poses): bob, roll and pitch amplitudes. */
export const HOVER_BOUND = { y: 0.012 + 0.004, roll: (1.1 * Math.PI) / 180, pitch: (0.6 * Math.PI) / 180 }
/** A virtual dome port (m): sightlines start on it, so the waterline sweeps across the lens while the camera crosses. */
export const LENS_PORT = 0.25
/** Hero → Stage 2: the slight nose-down while the sub goes in, and the slight nose-up while it turns, degrees. */
export const DIVE_DIP = 5
/** Hero → Stage 2: the most the sub may lean into its sideways travel, degrees (with the hover roll, under 3°). */
export const DIVE_BANK = 1.5
export const DIVE_RISE = 6
/** Hero → Stage 2: how far the camera tilts down (degrees) to carry the framed sub below the surface ahead of it. */
export const DIVE_TILT = 8
/**
 * Where in a segment (0–1 of the scroll between two stages) things move: every transition moves between the holds at
 * either end (stageBlend's smoothstep over MOVE). Hero → Stage 2 turns and travels over exactly that; its descent
 * starts a little sooner (the sub has to be under before it can swim off) and its camera follows a little later.
 */
const MOVE = { start: 0.18, end: 0.82 }
/** Hero → Stage 2: the camera's tilt down (in, then back out) and its descent through the surface. */
const DIVE_TILT_IN = { start: 0.06, end: 0.28 }
const DIVE_CAM = { start: 0.34, end: 0.82 }
/**
 * While the camera looks down the sub shows more of its top, so it would look bigger: the camera eases back this
 * share of its distance with the tilt (never toward the sub), keeping its size on screen steady.
 */
const DIVE_EASE_BACK = 0.035
/** The tilt eases back over this share of the camera's descent: by then the camera is deep enough to keep it under. */
const DIVE_TILT_BACK = 1

/**
 * Stage 5 in the water scene: the sub seen from overhead, as in IMG_7221 (the approved composition), its long axis
 * running up the screen with the nose at the top, its top toward the level camera and the side pods either side. Its
 * place and size are the reference's, a touch higher and smaller, so the turn into it keeps 2vw from the bottom edge. The front ends square to the camera: neither the lamps nor the rear ends face the viewer.
 */
export const STAGE5_POSE = { yaw: 450, pitch: 90, roll: 0, tilt: 0, screen: { x: 0.665, y: 0.6 }, size: { axis: 'h' as const, value: 0.56 } }

/**
 * Stage 4 in the water scene: the sub in the left-middle of the frame, a little smaller than the reference's and lifted
 * off the bottom, its nose raised a restrained few degrees so the headlights carry diagonally up and right, through the
 * Stage 4 copy (the beams aim at it: see the scene).
 */
export const STAGE4_POSE = { pitch: 15, screen: { x: 0.25, y: 0.62 }, size: { axis: 'w' as const, value: 0.4 } }

/**
 * The approved stages, with three changes for the water scene: the hero sits level on the water (no camera-tilt
 * lean), Stage 4 is STAGE4_POSE, and Stage 5 is the overhead view of STAGE5_POSE.
 */
export const WATER_STAGES: readonly StagePose[] = STAGES.map((s, i) => {
  if (i === 0) return { ...s, tilt: 0 }
  if (i === 3) return { ...s, ...STAGE4_POSE }
  if (i === 4) return { ...s, ...STAGE5_POSE }
  return s
})

const X = new Vector3(1, 0, 0)

function smooth(e0: number, e1: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)))
  return t * t * (3 - 2 * t)
}

export interface StageWorld {
  /** sub position (m) and orientation, world space */
  sub: Vector3
  q: Quaternion
  /** camera height (m) and pitch (rad, + looks up); the camera sits over the origin looking down −Z */
  camY: number
  pitch: number
  fov: number
}

/** World height of the sub's lowest point over its whole hover (hover bob, roll and pitch at their extremes). */
export function hoverLowestY(points: readonly Vector3[], q: Quaternion, centre: Vector3) {
  const hq = new Quaternion()
  const e = new Euler()
  const v = new Vector3()
  let lowest = Infinity
  for (const roll of [-HOVER_BOUND.roll, 0, HOVER_BOUND.roll]) {
    for (const pitch of [-HOVER_BOUND.pitch, 0, HOVER_BOUND.pitch]) {
      hq.setFromEuler(e.set(roll, 0, pitch, 'YZX')).premultiply(q)
      for (const p of points) lowest = Math.min(lowest, v.copy(p).applyQuaternion(hq).add(centre).y)
    }
  }
  return lowest - HOVER_BOUND.y
}

/** Metres at distance `dist` that make one screen pixel, for a viewport `h` px tall. */
export function metresPerPixel(dist: number, fov: number, h: number) {
  return (dist * Math.tan((fov * Math.PI) / 360)) / (h / 2)
}

/**
 * The hero, level on the water: the camera sits CAMERA_Y[0] above the mean surface and pitches so that the sub, in
 * its approved place on screen, has its lowest hover point HERO_GAP_PX above still water right under it. This only
 * stages it: live, the scene sets its height over the waves (see heroRide).
 */
function heroWorld(points: readonly Vector3[], w: number, h: number): StageWorld {
  const s = WATER_STAGES[0]
  const level = poseQuaternion(s)
  const camY = CAMERA_Y[0]
  const place = (pitch: number) => {
    const R = new Quaternion().setFromAxisAngle(X, pitch)
    const qCam = R.clone().invert().multiply(level) // the level sub as the camera sees it
    const p = placeInView(points, qCam, { ...s.camera, aspect: w / h }, s.screen, s.size)
    const offset = new Vector3(p.x, p.y, -s.camera.dist).divideScalar(p.scale)
    const centre = offset.clone().applyQuaternion(R).add(new Vector3(0, camY, 0))
    const gap = HERO_GAP_PX * metresPerPixel(offset.length(), s.camera.fov, h)
    return { centre, lowest: hoverLowestY(points, level, centre), gap }
  }
  // the lowest point rises as the camera pitches up (the sub keeps its place on screen): bisect
  let lo = (-10 * Math.PI) / 180
  let hi = (10 * Math.PI) / 180
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2
    const r = place(mid)
    if (r.lowest > r.gap) hi = mid
    else lo = mid
  }
  const pitch = (lo + hi) / 2
  return { sub: place(pitch).centre, q: level.clone(), camY, pitch, fov: s.camera.fov }
}

/** Each stage placed in the world, for a w × h viewport. `points` is the sub's silhouette (model space). */
export function stageWorlds(points: readonly Vector3[], w: number, h: number): StageWorld[] {
  return WATER_STAGES.map((s, i) => {
    if (i === 0) return heroWorld(points, w, h)
    const q = poseQuaternion(s)
    const p = placeInView(points, q, { ...s.camera, aspect: w / h }, s.screen, s.size)
    const offset = new Vector3(p.x, p.y, -s.camera.dist).divideScalar(p.scale)
    return { sub: offset.add(new Vector3(0, CAMERA_Y[i], 0)), q, camY: CAMERA_Y[i], pitch: 0, fov: s.camera.fov }
  })
}

/** Hero: the screen gap the sub keeps over the live water right under its underside, px. */
export const HERO_CLEAR_PX = 13
/** Hero: what is left of the hover bob near the surface, ± px. */
export const HERO_BOB_PX = 1
/** The ride follows the water averaged over this time scale (s, a Gaussian window centred on now). */
const RIDE_SMOOTH = 0.06
const RIDE_TAPS = [-4, -3, -2, -1, 0, 1, 2, 3, 4].map((i) => ({ dt: (i / 2) * RIDE_SMOOTH, w: Math.exp(-(i * i) / 8) }))
const RIDE_WEIGHT = RIDE_TAPS.reduce((s, x) => s + x.w, 0)

/**
 * For the hero camera and a viewport `h` px tall: the vertical metres at world point p that make HERO_CLEAR_PX on
 * screen (each point by its own distance, as the gap is measured).
 */
export function heroGapAt(cam: PerspectiveCamera, h: number) {
  const inv = cam.quaternion.clone().invert()
  const v = new Vector3()
  const scale = (HERO_CLEAR_PX * Math.tan((cam.fov * Math.PI) / 360)) / (h / 2)
  return (p: Vector3) => {
    const depth = -v.copy(p).sub(cam.position).applyQuaternion(inv).z
    return (depth * scale) / Math.cos(cam.rotation.x)
  }
}

/**
 * Hero: where the sub's lowest point should be now, so every point of its underside (`bottom`, world, lowest at
 * `lowestY`) keeps HERO_CLEAR_PX over the live water right under it. The water is known ahead (it is analytic), so
 * the height it needs is averaged over a short window centred on now: the sub rises and settles with the crests
 * smoothly both ways, with no lag and no jump. `hoverY` (the hover bob, m) adds only a gentle ±HERO_BOB_PX.
 */
export function heroRide(
  bottom: readonly Vector3[],
  lowestY: number,
  t: number,
  heightAt: (x: number, z: number, t: number) => number,
  gapAt: (p: Vector3) => number,
  hoverY: number,
) {
  const gaps = bottom.map(gapAt)
  let need = 0
  for (const tap of RIDE_TAPS) {
    let lift = -Infinity
    bottom.forEach((p, i) => {
      lift = Math.max(lift, heightAt(p.x, p.z, t + tap.dt) + gaps[i] - (p.y - lowestY))
    })
    need += lift * tap.w
  }
  const perPx = Math.min(...gaps) / HERO_CLEAR_PX
  return need / RIDE_WEIGHT + (hoverY / HOVER_BOUND.y) * HERO_BOB_PX * perPx
}

/**
 * The wave ride's lift for the sub now (m, added to its height): what the live water needs at the hero height
 * (heroRide), for the sub `drop` metres below that height on its way down, scaled by `share` (1 at the hero → 0 once
 * it has gone down). Measured at the hero height, so it only ever adds the waves' own small correction: it never pulls
 * the diving sub back toward the surface.
 */
export function heroLift(
  bottom: readonly Vector3[],
  lowestY: number,
  t: number,
  heightAt: (x: number, z: number, t: number) => number,
  gapAt: (p: Vector3) => number,
  hoverY: number,
  drop: number,
  share: number,
) {
  return (heroRide(bottom, lowestY, t, heightAt, gapAt, hoverY) - lowestY - drop) * share
}

/**
 * The Stage 4 headlight lenses' glow against the visual progress: off to 68.4% (the sub has all but settled), then
 * igniting through these points to full at 70%, before the beams.
 */
export const LAMP_CURVE: readonly (readonly [number, number])[] = [[0.684, 0], [0.688, 0.2], [0.692, 0.52], [0.696, 0.84], [0.7, 1]]

/** The beams once the lenses have lit: their light rises over BEAM_RISE, and their front travels out over BEAM_REACH,
 *  from the lamps through the copy and on past it (see the scene). */
export const BEAM_RISE = [0.692, 0.714] as const
export const BEAM_REACH = [0.695, 0.722] as const

/**
 * Tangents for a monotone cubic through LAMP_CURVE (Fritsch–Butland): it passes exactly through every point, never
 * overshoots or dips, and starts and ends at rest, so the lights rise steadily with no flash, step or kink.
 */
const LAMP_TANGENTS = LAMP_CURVE.map((_, i) => {
  if (i === 0 || i === LAMP_CURVE.length - 1) return 0
  const [x0, y0] = LAMP_CURVE[i - 1]
  const [x1, y1] = LAMP_CURVE[i]
  const [x2, y2] = LAMP_CURVE[i + 1]
  const h0 = x1 - x0
  const h1 = x2 - x1
  const d0 = (y1 - y0) / h0
  const d1 = (y2 - y1) / h1
  return d0 * d1 > 0 ? (3 * (h0 + h1)) / ((2 * h1 + h0) / d0 + (h1 + 2 * h0) / d1) : 0
})

/** The raw page scroll (0–1): scrollY / (scrollHeight − innerHeight), read live. Only ever the visual progress's target. */
export function rawScroll(scrollY: number, scrollHeight: number, innerHeight: number) {
  const max = scrollHeight - innerHeight
  return max > 0 ? Math.min(1, Math.max(0, scrollY / max)) : 0
}

/** The headlight lenses' glow (0–1) at a progress, from LAMP_CURVE. */
export function lampFade(p: number) {
  const n = LAMP_CURVE.length
  if (p <= LAMP_CURVE[0][0]) return 0
  if (p >= LAMP_CURVE[n - 1][0]) return 1
  let i = 0
  while (p > LAMP_CURVE[i + 1][0]) i++
  const [x0, y0] = LAMP_CURVE[i]
  const [x1, y1] = LAMP_CURVE[i + 1]
  const h = x1 - x0
  const t = (p - x0) / h
  const t2 = t * t
  const t3 = t2 * t
  return (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * h * LAMP_TANGENTS[i] + (-2 * t3 + 3 * t2) * y1 + (t3 - t2) * h * LAMP_TANGENTS[i + 1]
}

/**
 * Headlight lenses and beams for a progress (the scene passes the visual progress, so they stay with the sub however
 * fast the scroll, and are the same both ways): off through Stage 3; on the way into Stage 4, as the sub all but
 * settles, the lenses ignite (LAMP_CURVE), then the beams strengthen (BEAM_RISE) while their front reaches out from the
 * lamps to the copy and past it (`reach`, 0–1 of the way, BEAM_REACH); on the way to Stage 5 the beams go first, then
 * the lenses, both well before Stage 5 (their reach stays out).
 */
export function lampLevels(progress: number) {
  const p = Math.min(Math.max(progress, 0), 1)
  const seg = p * (STAGES.length - 1)
  let lens = 0
  let beams = 0
  let reach = 0
  if (seg >= 2 && seg <= 3) {
    lens = lampFade(p)
    beams = smooth(BEAM_RISE[0], BEAM_RISE[1], p)
    reach = smooth(BEAM_REACH[0], BEAM_REACH[1], p)
  } else if (seg > 3 && seg < 4) {
    const u = seg - 3
    beams = 1 - smooth(0.2, 0.36, u)
    lens = 1 - smooth(0.3, 0.45, u)
    reach = 1
  }
  return { lens, beams, reach }
}

/**
 * The Stage 5 visibility light (a subtle underwater fill and rim on the sub alone, see the scene): 0 through Stage 4,
 * rising smoothly as the sub turns into Stage 5, full once it has settled there. Independent of the headlights.
 */
export function stage5Light(progress: number) {
  const seg = Math.min(Math.max(progress, 0), 1) * (STAGES.length - 1)
  return seg > 3 ? smooth(0.5, MOVE.end, seg - 3) : 0
}

/** Yaw path for a turn: the end yaw moved by whole turns so the front swings away from the camera (through 90°). */
export function awayYaw(from: number, to: number) {
  let best = to
  let bestSpan = Infinity
  for (let k = -3; k <= 3; k++) {
    const end = to + 360 * k
    const lo = Math.min(from, end)
    const hi = Math.max(from, end)
    const passes = (deg: number) => Math.floor((hi - deg) / 360) >= Math.ceil((lo - deg) / 360)
    const toward = (d: number) => { // strictly inside the span, not at an end
      const n = Math.ceil((lo - d) / 360)
      const x = d + 360 * n
      return x > lo && x < hi
    }
    if (passes(90) && !toward(270) && Math.abs(end - from) < bestSpan) {
      best = end
      bestSpan = Math.abs(end - from)
    }
  }
  return best
}

/**
 * The sub's orientation along a segment (u = 0 → 1): between the first four stages its yaw swings the long way
 * round, through the rear and side profile, so the front and headlights never point at the camera; pitch, roll and
 * tilt blend alongside. Into Stage 5 it turns evenly (one slerp) from Stage 4's pose into the overhead view, rolling
 * its top toward the camera. Reversing retraces the same path.
 */
export function segmentOrientation(worlds: readonly StageWorld[], from: number, u: number, out: Quaternion) {
  // into Stage 5: one even turn (a slerp) on the shared progress, spread over the whole move
  if (from >= 3) return out.slerpQuaternions(worlds[3].q, worlds[4].q, u)
  const a = WATER_STAGES[from]
  const b = WATER_STAGES[from + 1]
  const l = (x: number, y: number) => x + (y - x) * u
  return poseQuaternion(
    { yaw: l(a.yaw, awayYaw(a.yaw, b.yaw)), pitch: l(a.pitch, b.pitch), roll: l(a.roll, b.roll), tilt: l(a.tilt, b.tilt) },
    out,
  )
}

/**
 * Hero → Stage 2, for the position u (0–1) through the segment: how far along each part of the move is. The sub's
 * framing travels from the Hero's to Stage 2's and it turns (`move`: the very curve every other transition moves on,
 * from rest to rest); the camera first tilts a little down (`tilt`, 0 → 1 → 0), which carries the framed sub below the
 * surface ahead of it (`sub`: how far that has gone), then descends through the surface after it (`cam`). `dip` and
 * `rise` are 0 → 1 → 0 bumps: the nose dips a little on the way in, and lifts a little through the turn, so its rear
 * passes the camera seen from above, never end-on.
 */
export function diveCurves(u: number) {
  const move = smooth(MOVE.start, MOVE.end, u)
  const sub = smooth(DIVE_TILT_IN.start, DIVE_TILT_IN.end, u)
  const cam = smooth(DIVE_CAM.start, DIVE_CAM.end, u)
  return {
    sub,
    move,
    tilt: sub * (1 - smooth(0, DIVE_TILT_BACK, cam)),
    cam,
    dip: Math.sin(Math.PI * smooth(DIVE_TILT_IN.start, 0.45, u)),
    rise: Math.sin(Math.PI * move),
  }
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const Y = new Vector3(0, 1, 0)
const qTurn = new Quaternion()
const qRest = new Quaternion()
const offA = new Vector3()
const offB = new Vector3()

/**
 * Hero → Stage 2 along one path, for the position u through the segment. The framing moves like every other
 * transition: the sub's place relative to the camera goes straight from the Hero's to Stage 2's (so its size on screen
 * changes steadily and it travels through the centre), while it turns. The water entry is a change of surroundings,
 * not a camera move onto the sub: the camera tilts down a little, which takes the framed sub under the surface first,
 * then goes down through the surface itself, the sub staying framed throughout. The turn is a quaternion slerp on the
 * travel's own progress: the heading swings about the vertical through the rear (the front never faces the camera),
 * and Stage 2's small view tilt is slerped in alongside, so the long body stays level and the sub arrives at Stage 2's
 * place and heading together. Everything is a function of u alone, so reversing retraces the same path; the holds at
 * either end give the settled stages exactly.
 */
function diveWorld(worlds: readonly StageWorld[], u: number, out: StageWorld) {
  const a = worlds[0]
  const b = worlds[1]
  const c = diveCurves(u)
  out.camY = lerp(a.camY, b.camY, c.cam)
  out.pitch = lerp(a.pitch, b.pitch, c.move) - (DIVE_TILT * Math.PI * c.tilt) / 180
  out.fov = lerp(a.fov, b.fov, c.move)
  out.sub
    .lerpVectors(camOffset(a, offA), camOffset(b, offB), c.move)
    .multiplyScalar(1 + DIVE_EASE_BACK * c.tilt)
    .applyAxisAngle(X, out.pitch)
  out.sub.y += out.camY
  // the heading turn (about the vertical, the long way: through the rear) and what is left of Stage 2's pose once
  // that turn is taken out (its small view tilt), both slerped on the one progress
  const turn = ((awayYaw(WATER_STAGES[0].yaw, WATER_STAGES[1].yaw) - WATER_STAGES[0].yaw) * Math.PI) / 180
  qRest.setFromAxisAngle(Y, -turn).multiply(b.q)
  out.q.slerpQuaternions(a.q, qRest, c.move).premultiply(qTurn.setFromAxisAngle(Y, turn * c.move))
  const nose = -DIVE_DIP * c.dip + DIVE_RISE * c.rise
  if (nose) out.q.multiply(dipQ.setFromAxisAngle(Z, (nose * Math.PI) / 180)) // about the beam: + lifts the nose (+X)
  return out
}

const Z = new Vector3(0, 0, 1)
const dipQ = new Quaternion()

/** The world-space target for a scroll progress (0–1): Hero → Stage 2 on its own path, the rest by blendWorld. */
export function stageWorld(worlds: readonly StageWorld[], progress: number, out: StageWorld) {
  const p = Math.min(Math.max(progress, 0), 1)
  const { from, to, t } = stageBlend(p)
  if (from === 0) return diveWorld(worlds, p * (STAGES.length - 1), out)
  return blendWorld(worlds, from, to, t, out)
}

/**
 * The world-space target between two neighbouring stages from Stage 2 on (k = eased blend, from stageBlend): all of
 * it moves together on k, the camera level, so the sub travels straight across the screen between the two stages.
 * (Hero → Stage 2 has its own path: stageWorld.)
 */
export function blendWorld(worlds: readonly StageWorld[], from: number, to: number, k: number, out: StageWorld) {
  const a = worlds[from]
  const b = worlds[to]
  segmentOrientation(worlds, from, k, out.q)
  out.camY = a.camY + (b.camY - a.camY) * k
  out.pitch = a.pitch + (b.pitch - a.pitch) * k
  out.fov = a.fov + (b.fov - a.fov) * k
  out.sub.lerpVectors(a.sub, b.sub, k)
  return out
}

/** The stage's sub position in its camera's frame (the camera sits over the origin, pitched about X). */
function camOffset(s: StageWorld, out: Vector3) {
  return out.set(s.sub.x, s.sub.y - s.camY, s.sub.z).applyAxisAngle(X, -s.pitch)
}

/** How much of the sub is still at the surface for a progress (1 at the hero, 0 once it has gone down): the wave ride. */
export function surfaceShare(progress: number) {
  const u = Math.min(Math.max(progress, 0), 1) * (STAGES.length - 1)
  return u < 1 ? 1 - diveCurves(u).sub : 0
}

export function emptyWorld(): StageWorld {
  return { sub: new Vector3(), q: new Quaternion(), camY: 0, pitch: 0, fov: 24 }
}

/** Scroll progress over which the lens is within reach of the waves (camera height target within ±0.15 m). */
export function crossingZone() {
  const camAt = (p: number) => {
    const u = p * (STAGES.length - 1)
    return u < 1 ? CAMERA_Y[0] + (CAMERA_Y[1] - CAMERA_Y[0]) * diveCurves(u).cam : CAMERA_Y[1]
  }
  let start = 0
  let end = 0
  for (let p = 0; p <= 0.25; p += 0.0001) {
    const y = camAt(p)
    if (!start && y < 0.15) start = p
    if (!end && y < -0.15) end = p
  }
  return { start, end }
}

/** How slowly the dive may pass through the crossing zone: progress per second (the zone takes ≥ ~0.77 s; see VisualProgress). */
export const CROSSING_RATE = 0.04

/** 0 at the surface → 1 deep: drives the light rig (matches the motion test's per-stage depth values). */
export function depthShade(camY: number) {
  return 1 - Math.exp(-Math.max(0, -camY) / 4)
}
