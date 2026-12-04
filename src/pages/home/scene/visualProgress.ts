import { MAX_STEP } from './spring'
import { CROSSING_RATE, crossingZone } from './dive'

/**
 * How the visual progress follows the raw scroll (progress units: 0 = Hero, 1 = Stage 5; one stage = 0.25).
 * - accel: how fast it speeds up (progress/s²)
 * - plan: the deceleration it plans its arrival with, so it slows into the target and never overshoots it
 * - brake: the hardest it slows down (when the scroll turns back mid-way); above `plan`, so arrivals always hold
 * - near: the rate of its final approach (1/s), which is also what keeps slow scrolling nearly 1:1
 * - maxSpeed: its top speed (progress/s)
 * - intoSurface: the deceleration it brakes with before the surface crossing, which it passes at CROSSING_RATE
 * A one-stage jump takes ~0.7 s, three stages ~1.2 s; slow scrolling trails by ~40–60 ms.
 */
export const VISUAL = { accel: 2.2, plan: 2.2, brake: 14, near: 20, maxSpeed: 1.5, intoSurface: 4 }

/** Integration step: every frame is split into steps no longer than this, so the motion is the same at any frame rate. */
const SUBSTEP = 1 / 240

const ZONE = crossingZone()

/**
 * The fastest the visual progress may move at `p` in direction `dir`: at CROSSING_RATE inside the surface crossing
 * zone, and on the way toward it no faster than it can brake down to that by the zone's edge.
 */
function surfaceLimit(p: number, dir: number) {
  if (dir > 0) {
    if (p < ZONE.start) return Math.sqrt(CROSSING_RATE ** 2 + 2 * VISUAL.intoSurface * (ZONE.start - p))
    if (p < ZONE.end) return CROSSING_RATE
  } else if (dir < 0) {
    if (p > ZONE.end) return Math.sqrt(CROSSING_RATE ** 2 + 2 * VISUAL.intoSurface * (p - ZONE.end))
    if (p > ZONE.start) return CROSSING_RATE
  }
  return Infinity
}

/**
 * The one progress every scroll-driven visual is drawn from (the sub's place and turn, the camera, which stage path,
 * the water and depth, the headlights, the copy). It moves toward the raw scroll every frame through every value in
 * between, speeding up and slowing down smoothly, at a limited speed, without overshooting; when the scroll turns
 * back it brakes and turns back from where it is. The scroll itself is never touched.
 */
export class VisualProgress {
  velocity = 0

  constructor(public value: number) {}

  step(target: number, dt: number) {
    const time = Math.min(Math.max(dt, 0), MAX_STEP)
    const n = Math.max(1, Math.ceil(time / SUBSTEP - 1e-9))
    for (let i = 0; i < n; i++) this.advance(target, time / n)
    return this.value
  }

  private advance(target: number, h: number) {
    const e = target - this.value
    const dir = Math.sign(e)
    const dist = Math.abs(e)
    // the speed it wants: as fast as it may go while it can still stop on the target (and pass the surface slowly)
    const want = dir * Math.min(VISUAL.maxSpeed, Math.sqrt(2 * VISUAL.plan * dist), VISUAL.near * dist, surfaceLimit(this.value, dir))
    const v = this.velocity
    const dv = want - v
    const slowing = v * dv < 0
    let next = v + Math.sign(dv) * Math.min(Math.abs(dv), (slowing ? VISUAL.brake : VISUAL.accel) * h)
    if (slowing && next * v < 0) next = 0 // turning back: stop first, then speed up the other way
    const limit = surfaceLimit(this.value, Math.sign(next))
    if (Math.abs(next) > limit) next = Math.sign(next) * limit
    this.velocity = next
    this.value += next * h
  }
}
