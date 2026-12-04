import type { Quaternion } from 'three'

/** Longest step any smoothing takes: a stalled or background tab must not make things jump. */
export const MAX_STEP = 0.1 // s

/**
 * A critically damped spring on one number. Uses the exact solution for the step, so the result depends only on
 * elapsed time, not on the frame rate; it never overshoots and keeps its velocity when the target moves.
 * `omega` is the stiffness (1/s): higher settles faster (≈ 4.7 / omega seconds to within 1%).
 */
export class Spring {
  velocity = 0

  constructor(
    public value: number,
    public omega: number,
  ) {}

  step(target: number, dt: number) {
    const h = Math.min(Math.max(dt, 0), MAX_STEP)
    const x = this.value - target
    const e = Math.exp(-this.omega * h)
    const k = (this.velocity + this.omega * x) * h
    this.value = target + (x + k) * e
    this.velocity = (this.velocity - this.omega * k) * e
    return this.value
  }
}

/** Exponential (frame-rate independent) turn of `q` toward `target`; `lambda` in 1/s. */
export function dampQuaternion(q: Quaternion, target: Quaternion, lambda: number, dt: number) {
  const h = Math.min(Math.max(dt, 0), MAX_STEP)
  return q.slerp(target, 1 - Math.exp(-lambda * h))
}
