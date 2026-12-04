/** Rolling frame statistics from requestAnimationFrame timestamps (ms). */
export interface FrameReport {
  fps: number
  /** frame intervals, ms */
  p50: number
  p95: number
  max: number
  /** frames longer than 25 ms (a visibly dropped frame at 60 Hz) in the window */
  long: number
  frames: number
}

const LONG_MS = 25

export class FrameStats {
  private times: number[] = []

  constructor(private readonly windowMs = 2000) {}

  frame(now: number) {
    this.times.push(now)
    const from = now - this.windowMs
    let drop = 0
    while (drop < this.times.length - 1 && this.times[drop] < from) drop++
    if (drop) this.times.splice(0, drop)
  }

  report(): FrameReport {
    const t = this.times
    const d: number[] = []
    for (let i = 1; i < t.length; i++) d.push(t[i] - t[i - 1])
    if (!d.length) return { fps: 0, p50: 0, p95: 0, max: 0, long: 0, frames: 0 }
    const s = [...d].sort((a, b) => a - b)
    const pick = (q: number) => s[Math.min(s.length - 1, Math.floor(q * s.length))]
    return {
      fps: (d.length * 1000) / (t[t.length - 1] - t[0]),
      p50: pick(0.5),
      p95: pick(0.95),
      max: s[s.length - 1],
      long: d.filter((x) => x > LONG_MS).length,
      frames: d.length,
    }
  }
}
