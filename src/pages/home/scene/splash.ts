import { Matrix4, Vector3 } from 'three'
import { airSources, emptySurface, type Entry, type EntrySurface, entryHeight, footprintOf, IRREGULAR } from './entry'
import { TIME_SCALE } from './ocean'

/**
 * The water's reaction to the sub entering it from the Hero: one episode, fired once and run on the scene's clock.
 *
 * - The episode fires the first frame the hull touches the moving surface (or the visual progress has passed the
 *   moment it would, so a fast scroll never skips it). Scrolling back and forth does not fire it again; it re-arms only
 *   once the page is back at the Hero.
 * - Trapped air comes out progressively: every anchor (places along the underside, the top frame's pockets, the middle
 *   of the top frame and each thruster duct) has its own depths, and releases one clustered batch of bubbles the first
 *   time it is that far under the moving surface on the way in. A jump of the visual progress sweeps the skipped
 *   stretch: every depth an anchor went past in it releases its batch, timed to when it was passed. The bubbles then
 *   rise on the clock, separate as they rise, and are gone before the surface, where the bigger ones break it (a small
 *   boil of foam). Once the camera has followed the sub under, a restrained trail leaves the rear thrusters for ~3 s.
 * - Scrolling back stops all release and fades the particles out (they never play backward).
 * - The surface (the shaders' one water height, uEntry*, in its irregular second form: see ./entry IRREGULAR): a
 *   shallow depression hugging the hull's elongated footprint while it is in the surface, springing back smoothly once
 *   it is through, and two ripple fronts from where it went in (one at the first touch, a weaker, more broken one once
 *   the hull is under), each a few partial arcs with gaps that spread and fade; a little lapping while the hull is in.
 * - Foam: a few small broken clusters, each seeded where the hull or its frame actually meets the water, in turn
 *   around it, with clear water between them; each drifts outward a little, breaks up and dissolves (uSplashFoam).
 */
export const SPLASH = {
  /** it re-arms once the visual progress is back at the Hero (at or below this) */
  rearm: 0.003,
  /** once it has fired, the sub back out of the water (this much visual progress before contact): all of it fades (s) */
  retreat: { by: 0.008, fade: 0.45 },
  /** scrolled back this much visual progress from the furthest it went: release stops and the particles fade (s) */
  reverse: { by: 0.012, fade: 0.6 },
  /**
   * the depression: depth (m) at full strength, its spring (Hz, damping ratio); it follows how far the hull is in the
   * surface, full while it moves and `idle` of that while the scroll rests (`speed`: visual progress/s counted as moving)
   */
  dip: { amp: 0.017, hz: 1.4, zeta: 0.9, idle: 0.25, speed: 0.03 },
  /**
   * the ripple fronts: crest height (m), speed (m/s) and decay (s); the second (once the hull is under) is `second` of
   * the first; each fades out before IRREGULAR.reach (see ./entry for their shape)
   */
  ripple: { amp: 0.008, speed: 0.4 * TIME_SCALE, life: 1.6, second: 0.4 },
  /** lapping against the hull while it is in the surface (m) */
  lap: 0.003,
  /**
   * foam: at most `clusters`, one seeded every `every` s while the hull is in the surface, each in its own direction
   * around it; size (m), outward drift (m/s) and life (s) each vary
   */
  foam: { clusters: 8, every: 0.2, apart: 0.16, size: [0.035, 0.065] as const, drift: [0.02, 0.05] as const, life: [2.2, 3.4] as const },
  bubbles: {
    max: 400,
    /** radii (m): microbubbles (texture), the readable ones, and the few big pockets of trapped air */
    micro: [0.0006, 0.0014] as const, body: [0.005, 0.01] as const, big: [0.012, 0.018] as const,
    /** rising speeds (m/s) */
    rise: { micro: [0.07, 0.13] as const, body: [0.2, 0.27] as const, big: [0.27, 0.33] as const },
    /** the trail once the camera is under: rate (1/s), for how long (s, ending over the second value) */
    trail: { rate: 5, until: [2.6, 3.4] as const },
    /** how long one may live (s) and fades out over at the end (s) */
    life: 9, end: 1,
    /** it is gone this far below the moving surface (m), fading out over the `surfaceFade` above that */
    surfaceGap: 0.004, surfaceFade: 0.05,
  },
  /** bubbles at least this big (m) break the surface as a small boil of foam (at most `max` at once, each `life` s) */
  boil: { min: 0.004, max: 12, life: 1.6 },
} as const

export const KIND_MICRO = 0
export const KIND_BODY = 1
export const KIND_BIG = 2

type AnchorKind = 'under' | 'pocket' | 'top' | 'duct'

/**
 * Random draws the bubbles' stream still makes where it once also threw droplets (12 at the first touch, 3 as each
 * top-frame pocket broke in, 6 draws each), so the approved bubble sequence is unchanged by their removal.
 */
const RETIRED_DRAWS = { fire: 72, pocket: 18 }

/** One batch of trapped air: how many of each size, released over `over` s, then `leak` more over `leakOver` s. */
export const BATCH: Record<AnchorKind, { micro: number; body: [number, number]; big: number; over: number; leak: number; leakOver: number; spread: number }> = {
  under: { micro: 6, body: [2, 3], big: 0, over: 0.3, leak: 0, leakOver: 0, spread: 0.03 },
  pocket: { micro: 6, body: [3, 4], big: 0.7, over: 0.5, leak: 2, leakOver: 2.5, spread: 0.02 },
  top: { micro: 4, body: [2, 3], big: 0.3, over: 0.4, leak: 1, leakOver: 2, spread: 0.02 },
  duct: { micro: 5, body: [2, 3], big: 0.25, over: 0.4, leak: 1, leakOver: 2, spread: 0.015 },
}

function smooth(e0: number, e1: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)))
  return t * t * (3 - 2 * t)
}

/** A seeded random stream: the same entry always releases the same bubbles. */
function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** A place trapped air comes out of, in the sub's model space, and the depths (m) it releases a batch at. */
export interface Anchor {
  at: Vector3
  kind: AnchorKind
  depths: number[]
}

/**
 * The anchors: four places along the underside (as each goes under, and once deeper), the top frame's two pockets and
 * its middle (at several depths: the air escapes them in turn), and each thruster duct (just under, and deeper,
 * staggered from duct to duct), so the release runs on through the whole dive to Stage 2.
 */
export function anchorsOf(points: readonly Vector3[], bottom: readonly Vector3[], ducts: readonly Vector3[]): Anchor[] {
  const out: Anchor[] = []
  const x0 = Math.min(...bottom.map((p) => p.x))
  const x1 = Math.max(...bottom.map((p) => p.x))
  for (let i = 0; i < 4; i++) {
    const a = x0 + ((x1 - x0) * i) / 4
    const b = x0 + ((x1 - x0) * (i + 1)) / 4
    const part = bottom.filter((p) => p.x >= a && p.x <= b)
    if (!part.length) continue
    const at = part.reduce((m, p) => m.add(p), new Vector3()).multiplyScalar(1 / part.length)
    out.push({ at, kind: 'under', depths: [0.01, 0.35 + 0.1 * i] })
  }
  const pockets = airSources(points, ducts).filter((s) => s.kind === 'frame')
  pockets.forEach((s, k) => out.push({ at: s.at.clone(), kind: 'pocket', depths: [0.02, 0.3 + 0.05 * k, 0.7 + 0.08 * k, 1.1 + 0.1 * k] }))
  const top = Math.max(...points.map((p) => p.y))
  const upper = points.filter((p) => p.y > top - 0.02)
  if (upper.length) {
    const at = upper.reduce((m, p) => m.add(p), new Vector3()).multiplyScalar(1 / upper.length)
    out.push({ at, kind: 'top', depths: [0.15, 0.55, 0.95, 1.3] })
  }
  ducts.forEach((d, k) => out.push({ at: d.clone(), kind: 'duct', depths: [0.04 + 0.03 * k, 0.5 + 0.11 * k] }))
  return out
}

/** Draw data for the shown bubbles: x, y, z, radius; alpha, kind (KIND_*), seed, unused. */
export interface ParticleFrame {
  data: Float32Array
  look: Float32Array
  count: number
  bubbles: number
  /** shown bubbles at or above the moving surface (there must never be any) */
  above: number
}

/** What one frame of the scene gives the entry. */
export interface SplashInput {
  /** the scene's clock (s) and this frame's step (s) */
  t: number
  dt: number
  /** the visual progress and its speed (progress/s) */
  vp: number
  speed: number
  /** the sub as drawn this frame (its world matrix: path pose, bob and lean) */
  sub: Matrix4
  /** the moving surface's height (the waves, without the entry's own disturbance) */
  height: (x: number, z: number) => number
  entry: Entry
}

/** The sub's own geometry the entry works from, in its model space. */
export interface SplashModel {
  points: readonly Vector3[]
  bottom: readonly Vector3[]
  ducts: readonly Vector3[]
}

export interface SplashState {
  /** it fires on the next touch */
  armed: boolean
  /** how many times it has fired since the page loaded */
  fired: number
  /** when it last fired (s); when the sub went back out of the water after that (s); when it was scrolled back (s) */
  at: number | null
  retreatAt: number | null
  reverseAt: number | null
  /** every anchor batch released in this episode: anchor, which of its depths, when (s), the visual progress then */
  releases: { anchor: number; depth: number; t: number; vp: number }[]
}

interface Pending { t: number; anchor: number; kind: number; spread: number }

export class Splash {
  /** the shaders' uEntry* (see ./entry) */
  readonly surface: EntrySurface = emptySurface()
  /** the shaders' uSplash: 1 while the foam clusters show (faded as the sub backs out), unused, unused, 1 while any boil shows */
  readonly foam: [number, number, number, number] = [0, 0, 0, 0]
  /** the shaders' uSplashFoam: each foam cluster now (x, z, how far through its life 0–1, size m; size 0: none) */
  readonly clusters = new Float32Array(SPLASH.foam.clusters * 4)
  /** the shaders' uSplashBoil: where bubbles broke the surface (x, z, when (s), size (m)) */
  readonly boils = new Float32Array(SPLASH.boil.max * 4)
  readonly frame: ParticleFrame
  readonly state: SplashState = { armed: false, fired: 0, at: null, retreatAt: null, reverseAt: null, releases: [] }
  readonly anchors: Anchor[]

  private started = false
  private random = rng(1)
  private readonly foot: ReturnType<typeof footprintOf>
  private readonly rear: Vector3[]
  // the depression's spring: how far in (0–1) and its rate
  private dip = 0
  private dipV = 0
  private furthest = 0
  private topUnder: number | null = null
  private cameraUnder: number | null = null
  /** each anchor: how many of its depths it has passed, and how deep it was last frame */
  private readonly passed: number[]
  private readonly lastDepth: number[]
  private pending: Pending[] = []
  private trailCarry = 0
  private boilNext = 0
  // the foam clusters: where each was seeded (x, z), when (s), size (m), drift (m/s, x and z), life (s)
  private readonly seeds = new Float32Array(SPLASH.foam.clusters * 7)
  private seeded = 0
  private foamRandom = rng(2)

  // bubbles: spawn time, start xyz, radius, rise, kick xz, drift xz, wobble amp, rate, phase, seed, kind, clarity
  private readonly b: { alive: Uint8Array; f: Float32Array }
  private readonly v = new Vector3()

  constructor(private readonly model: SplashModel) {
    this.foot = footprintOf(model.points)
    this.anchors = anchorsOf(model.points, model.bottom, model.ducts)
    const minX = Math.min(...model.ducts.map((p) => p.x))
    this.rear = model.ducts.filter((p) => p.x < minX + 0.02)
    this.passed = this.anchors.map(() => 0)
    this.lastDepth = this.anchors.map(() => -Infinity)
    const B = SPLASH.bubbles.max
    this.b = { alive: new Uint8Array(B), f: new Float32Array(B * 16) }
    this.frame = { data: new Float32Array(B * 4), look: new Float32Array(B * 4), count: 0, bubbles: 0, above: 0 }
  }

  /** One frame: fire, re-arm or fade; release the anchors that went deep enough; move the surface and every particle. */
  step(i: SplashInput) {
    const P = i.entry.profile
    const S = this.state
    if (!this.started) {
      this.started = true
      S.armed = i.vp < P.contact - SPLASH.retreat.by
    }
    if (i.vp <= SPLASH.rearm) {
      if (!S.armed) this.reset()
      S.armed = true
    } else if (S.armed && (i.vp >= P.contact || this.touching(i))) {
      S.armed = false
      this.fire(i)
    }
    if (S.at === null) {
      this.idle()
      return
    }
    const tau = i.t - S.at
    if (S.retreatAt === null && i.vp < P.contact - SPLASH.retreat.by) S.retreatAt = i.t
    this.furthest = Math.max(this.furthest, i.vp)
    if (S.reverseAt === null && i.vp < this.furthest - SPLASH.reverse.by) S.reverseAt = i.t
    const fade = S.retreatAt === null ? 1 : 1 - smooth(S.retreatAt, S.retreatAt + SPLASH.retreat.fade, i.t)
    const particleFade = fade * (S.reverseAt === null ? 1 : 1 - smooth(S.reverseAt, S.reverseAt + SPLASH.reverse.fade, i.t))
    const releasing = S.retreatAt === null && S.reverseAt === null
    if (!releasing) this.pending.length = 0
    if (this.topUnder === null && i.vp >= P.topUnder) this.topUnder = i.t
    if (this.cameraUnder === null && i.vp >= P.cameraUnder) this.cameraUnder = i.t

    // the depression: sprung toward how far the hull is in the surface, more while it moves
    const D = SPLASH.dip
    const inSurface = i.entry.source(i.vp)
    const moving = D.idle + (1 - D.idle) * Math.min(1, Math.abs(i.speed) / D.speed)
    const target = S.retreatAt === null ? inSurface * moving : 0
    const w = 2 * Math.PI * D.hz
    const n = Math.max(1, Math.ceil(i.dt / (1 / 240)))
    for (let k = 0; k < n; k++) {
      const h = i.dt / n
      this.dipV += (w * w * (target - this.dip) - 2 * D.zeta * w * this.dipV) * h
      this.dip += this.dipV * h
    }

    // the surface's reaction (uEntry*, in its irregular second form): the depression, the lapping, the two fronts
    const s = this.surface
    const RP = SPLASH.ripple
    const front = (age: number, a: number, k: number) => {
      const r = RP.speed * age
      const h = age > 0 ? a * RP.amp * Math.exp(-age / RP.life) * (1 - smooth(IRREGULAR.reach * 0.55, IRREGULAR.reach * 0.9, r)) * fade : 0
      s.front[2 * k] = r
      s.front[2 * k + 1] = h > 1e-4 ? h : 0
    }
    front(tau, 1, 0)
    front(this.topUnder === null ? 0 : i.t - this.topUnder, RP.second, 1)
    s.ring.fill(0)
    s.amp[0] = -D.amp * this.dip * fade
    s.amp[1] = S.retreatAt === null ? SPLASH.lap * inSurface : 0
    s.amp[2] = 0
    s.amp[3] = s.front[1] > 0 || s.front[3] > 0 || Math.abs(s.amp[0]) > 2e-5 || s.amp[1] > 2e-5 ? 2 : 0
    const f = this.footAt(i.sub)
    for (let k = 0; k < 4; k++) s.foot[k] = f[k]
    s.half[0] = this.foot.half[0]
    s.half[1] = this.foot.half[1]

    // the foam clusters: seeded where the hull meets the water while it is in the surface, then drifting and dissolving
    if (S.retreatAt === null && (inSurface > 0 || tau < 0.3)) this.seedFoam(i, tau)
    this.foam[0] = this.moveFoam(i.t) ? fade : 0

    if (releasing) {
      this.release(i)
      this.trail(i)
    }
    this.move(i, particleFade)
    let boiling = 0
    for (let j = 0; j < SPLASH.boil.max; j++) if (this.boils[j * 4 + 3] > 0 && i.t - this.boils[j * 4 + 2] < SPLASH.boil.life) boiling = 1
    this.foam[3] = boiling * fade
  }

  /** The surface's height at (x, z) with this entry's reaction on top of the waves. */
  heightAt(i: Pick<SplashInput, 'height' | 't'>, x: number, z: number) {
    return i.height(x, z) + entryHeight(x, z, i.t, this.surface)
  }

  /** The most the reaction adds to or takes from the water's height anywhere (m). */
  reach() {
    const a = this.surface.amp
    return a[3] > 0.5 ? Math.abs(a[0]) + a[1] + Math.max(this.surface.front[1], this.surface.front[3]) : 0
  }

  private fire(i: SplashInput) {
    const S = this.state
    this.reset()
    S.at = i.t
    S.fired++
    this.random = rng(0x5eed + S.fired * 7919)
    this.furthest = i.vp
    this.foamRandom = rng(0xf0a3 + S.fired * 104729)
    const f = this.footAt(i.sub)
    for (let k = 0; k < 4; k++) this.surface.ringAt[k] = f[k]
    // (the bubbles' random stream once also threw droplets here: its draws are kept so the approved bubbles stay the same)
    for (let k = 0; k < RETIRED_DRAWS.fire; k++) this.random()
  }

  /** Back to nothing (re-armed at the Hero, or about to fire). */
  private reset() {
    const S = this.state
    S.at = null
    S.retreatAt = null
    S.reverseAt = null
    S.releases = []
    this.dip = 0
    this.dipV = 0
    this.topUnder = null
    this.cameraUnder = null
    this.passed.fill(0)
    this.lastDepth.fill(-Infinity)
    this.pending = []
    this.trailCarry = 0
    this.boils.fill(0)
    this.seeds.fill(0)
    this.clusters.fill(0)
    this.seeded = 0
    this.b.alive.fill(0)
    this.idle()
  }

  private idle() {
    const a = this.surface.amp
    a[0] = a[1] = a[2] = a[3] = 0
    this.surface.ring.fill(0)
    this.surface.front.fill(0)
    this.foam[0] = 0
    this.foam[3] = 0
    this.frame.count = this.frame.bubbles = this.frame.above = 0
  }

  /** The footprint (centre x, z, long axis cos, sin) of the sub as drawn. */
  private footAt(m: Matrix4): [number, number, number, number] {
    const c = this.v.copy(this.foot.centre).applyMatrix4(m)
    const e = m.elements
    const len = Math.hypot(e[0], e[2]) || 1
    return [c.x, c.z, e[0] / len, e[2] / len]
  }

  private touching(i: SplashInput) {
    for (const p of this.model.bottom) {
      const w = this.v.copy(p).applyMatrix4(i.sub)
      if (w.y <= i.height(w.x, w.z)) return true
    }
    return false
  }

  /**
   * Each anchor releases a batch at each of its depths, once, the first time it is that deep: everything passed since
   * the last frame (however far the visual progress jumped) is released, timed to when it was passed.
   */
  private release(i: SplashInput) {
    const S = this.state
    this.anchors.forEach((a, k) => {
      const w = this.v.copy(a.at).applyMatrix4(i.sub)
      const surface = i.height(w.x, w.z)
      const depth = surface - w.y
      const before = this.lastDepth[k]
      this.lastDepth[k] = depth
      while (this.passed[k] < a.depths.length && depth >= a.depths[this.passed[k]]) {
        const d = a.depths[this.passed[k]]
        // when it was passed: between the last frame and this one, in proportion to how deep it was then and now
        const u = Number.isFinite(before) && depth > before ? Math.min(1, Math.max(0, (d - before) / (depth - before))) : 1
        const when = i.t - i.dt * (1 - u)
        S.releases.push({ anchor: k, depth: this.passed[k], t: when, vp: i.vp })
        this.schedule(k, a.kind, when)
        if (a.kind === 'pocket' && this.passed[k] === 0) for (let j = 0; j < RETIRED_DRAWS.pocket; j++) this.random()
        this.passed[k]++
      }
    })
    // release what is due (a jumped stretch releases at once, aged by how long ago it was due)
    let keep = 0
    for (const p of this.pending) {
      if (p.t <= i.t) this.spawnBubble(i, this.anchors[p.anchor].at, p.spread, p.kind, i.t - p.t)
      else this.pending[keep++] = p
    }
    this.pending.length = keep
  }

  private schedule(anchor: number, kind: AnchorKind, at: number) {
    const r = this.random
    const B = BATCH[kind]
    const add = (k: number, t: number) => this.pending.push({ t, anchor, kind: k, spread: B.spread })
    const body = B.body[0] + Math.floor(r() * (B.body[1] - B.body[0] + 1))
    for (let j = 0; j < body; j++) add(KIND_BODY, at + B.over * r() * r())
    if (r() < B.big) add(KIND_BIG, at + B.over * 0.3 * r())
    for (let j = 0; j < B.micro; j++) add(KIND_MICRO, at + B.over * r())
    for (let j = 0; j < B.leak; j++) add(KIND_BODY, at + B.over + B.leakOver * r())
  }

  /** The restrained trail from the rear thrusters, for ~3 s once the camera has followed the sub under. */
  private trail(i: SplashInput) {
    if (this.cameraUnder === null || !this.rear.length) return
    const T = SPLASH.bubbles.trail
    const a = i.t - this.cameraUnder
    this.trailCarry += T.rate * (1 - smooth(T.until[0], T.until[1], a)) * i.dt
    while (this.trailCarry >= 1) {
      this.trailCarry -= 1
      const r = this.random
      this.spawnBubble(i, this.rear[Math.floor(r() * this.rear.length)], 0.012, r() < 0.55 ? KIND_MICRO : KIND_BODY, r() * i.dt, 0.6)
    }
  }

  /** Where the hull meets the moving surface now (world points), or none. */
  private waterline(i: SplashInput) {
    const out: number[] = []
    for (let k = 0; k < this.model.points.length; k += 8) {
      const w = this.v.copy(this.model.points[k]).applyMatrix4(i.sub)
      const h = i.height(w.x, w.z)
      if (Math.abs(w.y - h) < 0.02) out.push(w.x, h, w.z)
    }
    return out
  }

  private spawnBubble(i: SplashInput, local: Vector3, spread: number, kind: number, age: number, clarity = 1) {
    const slot = this.b.alive.indexOf(0)
    if (slot < 0) return
    const r = this.random
    const B = SPLASH.bubbles
    const a = 2 * Math.PI * r()
    const d = spread * Math.sqrt(r())
    const w = this.v.set(local.x + d * Math.cos(a), local.y + (r() - 0.5) * spread * 0.5, local.z + d * Math.sin(a)).applyMatrix4(i.sub)
    const [r0, r1] = kind === KIND_MICRO ? B.micro : kind === KIND_BIG ? B.big : B.body
    const rad = r0 + (r1 - r0) * r()
    if (w.y + rad > i.height(w.x, w.z) - B.surfaceFade) return // too close to the surface to show
    const [s0, s1] = kind === KIND_MICRO ? B.rise.micro : kind === KIND_BIG ? B.rise.big : B.rise.body
    // pushed off the hull a little at first (outward from its centre), then drifting slightly
    let ox = w.x - i.sub.elements[12]
    let oz = w.z - i.sub.elements[14]
    const ol = Math.hypot(ox, oz) || 1
    ox /= ol
    oz /= ol
    const kick = 0.01 + 0.04 * r()
    const f = this.b.f
    const o = slot * 16
    f[o] = i.t - age
    f[o + 1] = w.x
    f[o + 2] = w.y
    f[o + 3] = w.z
    f[o + 4] = rad
    f[o + 5] = s0 + (s1 - s0) * r()
    f[o + 6] = ox * kick
    f[o + 7] = oz * kick
    f[o + 8] = 0.02 * (r() - 0.5)
    f[o + 9] = 0.02 * (r() - 0.5)
    // the readable ones zig-zag a little as they rise (more the bigger), microbubbles barely
    f[o + 10] = kind === KIND_MICRO ? 0.0005 * r() : kind === KIND_BIG ? 0.008 + 0.006 * r() : 0.003 + 0.004 * r()
    f[o + 11] = kind === KIND_MICRO ? 5 + 5 * r() : 9 + 7 * r()
    f[o + 12] = 2 * Math.PI * r()
    f[o + 13] = r()
    f[o + 14] = kind
    f[o + 15] = clarity * (0.75 + 0.25 * r())
    this.b.alive[slot] = 1
  }

  private move(i: SplashInput, fade: number) {
    const out = this.frame
    out.count = out.bubbles = out.above = 0
    const B = SPLASH.bubbles
    const bf = this.b.f
    for (let k = 0; k < this.b.alive.length; k++) {
      if (!this.b.alive[k]) continue
      const o = k * 16
      const age = i.t - bf[o]
      if (age > B.life) { this.b.alive[k] = 0; continue }
      // it speeds up to its rising speed, its push off the hull dies away, and it zig-zags as it rises
      const up = bf[o + 5] * (age - 0.2 * (1 - Math.exp(-age / 0.2)))
      const push = 0.3 * (1 - Math.exp(-age / 0.3))
      const grow = smooth(0, 0.5, age)
      const wob = bf[o + 10] * grow * Math.sin(bf[o + 11] * i.t + bf[o + 12])
      const wob2 = bf[o + 10] * grow * 0.6 * Math.cos(bf[o + 11] * 0.7 * i.t + bf[o + 12] * 1.3)
      const x = bf[o + 1] + bf[o + 6] * push + bf[o + 8] * age + wob
      const y = bf[o + 2] + up
      const z = bf[o + 3] + bf[o + 7] * push + bf[o + 9] * age + wob2
      const rad = bf[o + 4]
      const gap = this.heightAt(i, x, z) - (y + rad)
      if (gap <= B.surfaceGap) {
        // the bigger ones break the surface: a small boil of foam
        if (rad >= SPLASH.boil.min && fade > 0.5) this.boil(x, z, i.t, rad)
        this.b.alive[k] = 0
        continue
      }
      const alpha = bf[o + 15] * smooth(0, 0.1, age) * (1 - smooth(B.life - B.end, B.life, age)) * smooth(B.surfaceGap, B.surfaceFade, gap) * fade
      if (alpha <= 0.003) continue
      if (gap <= 0) out.above++
      this.put(x, y, z, rad, alpha, bf[o + 14], bf[o + 13])
      out.bubbles++
    }
  }

  private boil(x: number, z: number, t: number, r: number) {
    const o = this.boilNext * 4
    this.boils[o] = x
    this.boils[o + 1] = z
    this.boils[o + 2] = t
    this.boils[o + 3] = r
    this.boilNext = (this.boilNext + 1) % SPLASH.boil.max
  }

  /**
   * One new foam cluster every SPLASH.foam.every s (at most SPLASH.foam.clusters): at a point where the hull or its
   * frame meets the water now, the furthest of a few candidates from the clusters already there, and only with at least
   * `apart` of clear water to each of them (otherwise it waits for the next frame's candidates).
   */
  private seedFoam(i: SplashInput, tau: number) {
    const F = SPLASH.foam
    if (this.seeded >= F.clusters || tau < this.seeded * F.every) return
    const r = this.foamRandom
    const line = this.waterline(i)
    const c = this.surface.foot
    let x = 0
    let z = 0
    let best = -1
    // a few candidates on the waterline; the one furthest from the clusters already there (where they are now)
    for (let n = 0; n < 10; n++) {
      let cx: number
      let cz: number
      if (line.length) {
        const k = Math.floor(r() * (line.length / 3)) * 3
        cx = line[k]
        cz = line[k + 2]
      } else {
        // (the hull is already through: the edge of where it went in)
        const a = 2 * Math.PI * r()
        const lx = Math.cos(a) * this.surface.half[0]
        const lz = Math.sin(a) * this.surface.half[1]
        const at = this.surface.ringAt
        cx = at[0] + lx * at[2] - lz * at[3]
        cz = at[1] + lx * at[3] + lz * at[2]
      }
      let gap = Infinity
      for (let k = 0; k < this.seeded; k++) gap = Math.min(gap, Math.hypot(cx - this.clusters[k * 4], cz - this.clusters[k * 4 + 1]))
      if (gap > best) {
        best = gap
        x = cx
        z = cz
      }
    }
    if (best < F.apart) return
    let ox = x - c[0]
    let oz = z - c[1]
    const ol = Math.hypot(ox, oz) || 1
    ox /= ol
    oz /= ol
    const drift = F.drift[0] + (F.drift[1] - F.drift[0]) * r()
    const o = this.seeded * 7
    this.seeds[o] = x + ox * 0.02
    this.seeds[o + 1] = z + oz * 0.02
    this.seeds[o + 2] = i.t
    this.seeds[o + 3] = F.size[0] + (F.size[1] - F.size[0]) * r()
    this.seeds[o + 4] = ox * drift
    this.seeds[o + 5] = oz * drift
    this.seeds[o + 6] = F.life[0] + (F.life[1] - F.life[0]) * r()
    this.seeded++
  }

  /** Each foam cluster now: drifted outward (slowing), how far through its life, its size (0 once it has dissolved). */
  private moveFoam(t: number) {
    let any = false
    for (let k = 0; k < SPLASH.foam.clusters; k++) {
      const o = k * 7
      const c = k * 4
      const age = t - this.seeds[o + 2]
      const life = this.seeds[o + 6]
      if (k >= this.seeded || age < 0 || age >= life) {
        this.clusters[c + 3] = 0
        continue
      }
      const travel = 1.2 * (1 - Math.exp(-age / 1.2))
      this.clusters[c] = this.seeds[o] + this.seeds[o + 4] * travel
      this.clusters[c + 1] = this.seeds[o + 1] + this.seeds[o + 5] * travel
      this.clusters[c + 2] = age / life
      this.clusters[c + 3] = this.seeds[o + 3]
      any = true
    }
    return any
  }

  private put(x: number, y: number, z: number, r: number, alpha: number, kind: number, seed: number) {
    const out = this.frame
    const n = out.count++
    out.data[n * 4] = x
    out.data[n * 4 + 1] = y
    out.data[n * 4 + 2] = z
    out.data[n * 4 + 3] = r
    out.look[n * 4] = alpha
    out.look[n * 4 + 1] = kind
    out.look[n * 4 + 2] = seed
    out.look[n * 4 + 3] = 0
  }
}

/** The foam's look on the water in GLSL (needs uSplash, uSplashFoam, uSplashBoil, uTime and vnoise). */
export const SPLASH_GLSL = /* glsl */ `
// The entry's foam (see ./splash): a few small broken clusters, each seeded where the hull meets the water, with clear
// water between them, drifting outward, breaking up and dissolving; and the small boils where bigger bubbles break the
// surface. pw is one pixel's size on the water (m): finer than a pixel, the lacing is averaged out rather than aliased.
float splashFoam(vec2 p, float pw) {
  float f = 0.0;
  if (uSplash.x > 0.0) {
    float fine = 1.0 - smoothstep(0.01, 0.03, pw);
    for (int i = 0; i < ${SPLASH.foam.clusters}; i++) {
      vec4 c = uSplashFoam[i];
      if (c.w <= 0.0) continue;
      vec2 d = (p - c.xy) * vec2(1.0, 0.8);
      float size = c.w * (1.0 + 0.5 * c.z);
      float r = length(d);
      if (r > size * 1.5) continue;
      vec2 q = d * 26.0 + vec2(float(i) * 7.31, float(i) * 3.17);
      float n = 0.6 * vnoise(q) + 0.4 * vnoise(q * 2.3 + c.z * 2.0);
      n = mix(0.5 + 0.25 * (n - 0.5), n, fine);
      float body = 1.0 - smoothstep(size * 0.4, size * 1.4, r);
      // it breaks up as it ages: fewer, smaller pieces, then gone
      float th = mix(0.42, 0.72, c.z);
      f = max(f, 0.6 * body * smoothstep(th, th + 0.08, n * (0.75 + 0.5 * body)) * (1.0 - smoothstep(0.65, 1.0, c.z)));
    }
    f *= uSplash.x;
  }
  if (uSplash.w > 0.0) {
    for (int i = 0; i < ${SPLASH.boil.max}; i++) {
      vec4 b = uSplashBoil[i];
      float age = uTime - b.z;
      if (b.w <= 0.0 || age < 0.0 || age > ${SPLASH.boil.life.toFixed(2)}) continue;
      float rad = 0.012 + (0.03 + 2.0 * b.w) * (1.0 - exp(-age / 0.35));
      float r = length((p - b.xy) * vec2(1.0, 1.4));
      if (r > rad * 1.3) continue;
      float spot = smoothstep(rad * 1.25, rad * 0.75, r) * mix(0.5, 1.0, vnoise((p - b.xy) * 60.0 + b.z));
      f = max(f, 0.6 * spot * (1.0 - smoothstep(0.3, ${SPLASH.boil.life.toFixed(2)}, age)));
    }
  }
  return f;
}
// its colour from above (lit by the sky, a little by the sun) and from below (the light let through it)
vec3 splashFoamAbove(vec3 N) { return uHaze * uSkyLight * (0.82 + 0.2 * max(dot(N, uSunDir), 0.0)); }
vec3 splashFoamBelow() { return uHaze * 0.55 + uShallow * 0.7; }
`
