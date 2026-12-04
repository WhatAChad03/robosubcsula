import { Matrix4, Vector3 } from 'three'
import { emptyWorld, stageWorld, type StageWorld } from './dive'
import { TIME_SCALE } from './ocean'

/**
 * The water's reaction to the sub entering it (Hero → Stage 2), as a function of the visual progress (vp) and the
 * scene's clock, so a slow, a fast and a reversed scroll all pass through exactly the same states:
 *
 * - the surface: one localized disturbance centred on the sub's footprint on the water: the water it pushes aside,
 *   raised in a rim around it while it goes through the surface, a little lapping against the hull, and one
 *   elliptical ring that spreads outward from where it went in. It is added to the one water height every
 *   water-aware shader uses (waterHeight), so the visible surface, the waterline on the hull and the traced view agree;
 * - foam: a thin, irregular edge on the hull, only where the hull meets the water (see SUB_PATCH), while it does;
 * - trapped air: small bubbles from a few places on the top frame and the open thruster ducts, each released at its
 *   own visual progress (fixed seeds), starting on the sub and rising through the water to just below the moving
 *   surface; the plume fades before Stage 2's resting pose.
 *
 * Everything that is placed (how far the ring has spread, each bubble's height) follows the visual progress; only the
 * water's own motion (the ring's crests, the lapping, a bubble's slight wobble) runs on the clock, as the waves do.
 */
export const ENTRY = {
  /** the water the hull pushes aside: a broad rim (m), as wide as the water mesh can draw, while it is in the surface */
  push: { amp: 0.01, width: 0.2 },
  /**
   * lapping against the hull while it is in the surface: amplitude, wavelength and reach (m), rate (rad/s); its phase
   * varies along the hull, so the waterline rises in one place as it drops in another
   */
  lap: { amp: 0.003, length: 0.14, reach: 0.08, omega: 6.5 },
  /**
   * the ring: amplitude and wavelength (m); how far out the water pushed at an instant has spread per unit of visual
   * progress since (m), how quickly it dies away (visual progress), how far out it is drawn (m), and how finely
   */
  ring: { amp: 0.0035, length: 0.28, speed: 5, life: 0.03, max: 0.9, samples: 32 },
  /** foam may form on the hull once its lowest point is this close to the mean level (m): the highest crests reach it */
  foamReach: 0.03,
  /** the trapped air */
  bubbles: {
    /** how many from each place on the top frame, and from each open duct */
    perFrame: 28,
    perDuct: 22,
    /**
     * releases begin this long after the place goes under (and no earlier than `beforeCamera` before the camera follows
     * it under, so the plume is seen leaving the sub rather than having risen out of view), and end by `lastRelease`
     */
    delay: 0.003,
    beforeCamera: 0.012,
    lastRelease: 0.165,
    /** the plume fades out over this range of visual progress, so it is gone before Stage 2's resting pose (0.205) */
    fade: [0.17, 0.195] as const,
    /** a bubble forms over this much visual progress (it never pops in), and leaves the sub's bob over this much */
    form: 0.002,
    detach: 0.004,
    /** it is gone this far below the moving surface (m), fading out over the `surfaceFade` above that */
    surfaceGap: 0.002,
    surfaceFade: 0.03,
  },
} as const

const STEP = 1e-4
const END = 0.25

function smooth(e0: number, e1: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)))
  return t * t * (3 - 2 * t)
}

/** A stable pseudo-random number in [0, 1) for (a, b): the same bubble always gets the same size, place and timing. */
function hash(a: number, b: number) {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35)
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d)
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39)
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296
}

export interface EntryProfile {
  /** the sub's lowest point reaches the mean surface */
  contact: number
  /** its highest point (the top frame) is under the mean surface */
  topUnder: number
  /** the camera has followed it through the surface */
  cameraUnder: number
  /** it is at rest in Stage 2 */
  settle: number
}

/** A place trapped air comes out of, in the sub's own frame. */
export interface AirSource {
  at: Vector3
  /** how far around `at` bubbles start (m) */
  spread: number
  kind: 'frame' | 'duct'
  /** the visual progress at which it goes under the mean surface */
  under: number
}

/**
 * Where trapped air comes out: the highest parts of the top frame's front, middle and rear thirds, and the two upper
 * thruster ducts (open cavities).
 */
export function airSources(points: readonly Vector3[], ducts: readonly Vector3[]): Omit<AirSource, 'under'>[] {
  const x0 = Math.min(...points.map((p) => p.x))
  const x1 = Math.max(...points.map((p) => p.x))
  const top = Math.max(...points.map((p) => p.y))
  const out: Omit<AirSource, 'under'>[] = []
  for (let i = 0; i < 3; i++) {
    const a = x0 + ((x1 - x0) * i) / 3
    const b = x0 + ((x1 - x0) * (i + 1)) / 3
    const third = points.filter((p) => p.x >= a && p.x <= b)
    if (!third.length) continue
    const high = Math.max(...third.map((p) => p.y))
    // the uppermost parts of this third (within 2 cm of its highest point), on the top frame (within 6 cm of the top)
    const upper = third.filter((p) => p.y > high - 0.02 && p.y > top - 0.06)
    if (!upper.length) continue
    const at = upper.reduce((m, p) => m.add(p), new Vector3()).multiplyScalar(1 / upper.length)
    const spread = Math.min(0.035, Math.max(...upper.map((p) => Math.hypot(p.x - at.x, p.z - at.z))))
    out.push({ at, spread: Math.max(spread, 0.01), kind: 'frame' })
  }
  // the two highest ducts
  for (const d of [...ducts].sort((p, q) => q.y - p.y).slice(0, 2)) out.push({ at: d.clone(), spread: 0.015, kind: 'duct' })
  return out
}

/** The sub's footprint on the water, in its own frame: the centre of its plan, and its half length and half width. */
export function footprintOf(points: readonly Vector3[]) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity
  for (const p of points) {
    x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z)
  }
  return { centre: new Vector3((x0 + x1) / 2, 0, (z0 + z1) / 2), half: [(x1 - x0) / 2 - 0.02, (z1 - z0) / 2 - 0.02] as [number, number] }
}

/** What the shaders need to draw the surface's reaction (the env uniforms uEntry*). */
export interface EntrySurface {
  /** the footprint now: centre x, z and its long axis (cos, sin) */
  foot: [number, number, number, number]
  /** its half length and half width (m) */
  half: [number, number]
  /**
   * push, lap and ring amplitudes (m), and 1 while any of it shows (2: the ring samples are its height profile itself,
   * signed, rather than the strength of a travelling wave train: see ./splash)
   */
  amp: [number, number, number, number]
  /** where the ring spreads from: the footprint at first contact (centre x, z, long axis cos, sin) */
  ringAt: [number, number, number, number]
  /** the ring's strength at ENTRY.ring.samples distances out from that footprint, 0 → ENTRY.ring.max */
  ring: Float32Array
  /** how much foam may form on the hull where it meets the water (0–1) */
  foam: number
  /** the second form only (amp[3] 2, see ./splash): its two ripple fronts, each how far out (m) and how high (m) */
  front: [number, number, number, number]
}

export function emptySurface(): EntrySurface {
  return { foot: [0, 0, 1, 0], half: [0.45, 0.3], amp: [0, 0, 0, 0], ringAt: [0, 0, 1, 0], ring: new Float32Array(ENTRY.ring.samples), foam: 0, front: [0, 0, 0, 0] }
}

/** How far a point is outside a footprint, along the line from its centre (m; negative inside). */
export function footReach(x: number, z: number, at: readonly number[], half: readonly number[]) {
  const dx = x - at[0]
  const dz = z - at[1]
  const u = (dx * at[2] + dz * at[3]) / half[0]
  const v = (-dx * at[3] + dz * at[2]) / half[1]
  // a rounded rectangle (superellipse, exponent 4): the frame's plan, corners included
  const rho = Math.sqrt(Math.sqrt(u * u * u * u + v * v * v * v))
  const r = Math.hypot(dx, dz)
  return r - r / Math.max(rho, 1e-3)
}

const RING_K = (2 * Math.PI) / ENTRY.ring.length
const RING_OMEGA = Math.sqrt(9.81 * RING_K) * TIME_SCALE
const LAP_K = (2 * Math.PI) / ENTRY.lap.length

/** The lapping's phase along the hull at (x, z): smooth, so neighbouring parts of the waterline move together. */
function lapPhase(x: number, z: number) {
  return 2.6 * Math.sin(8.3 * x + 1.3) + 2.2 * Math.sin(6.1 * z - 0.7) + 1.5 * Math.sin(5.2 * (x + z))
}

/**
 * The surface's reaction at (x, z) at time t (m, on top of the waves). The same sum as entryHeight in ENTRY_GLSL;
 * `full` false keeps only the broad rim (the part the water mesh carries; the rest is in its shading).
 */
export function entryHeight(x: number, z: number, t: number, s: EntrySurface, full = true) {
  if (s.amp[3] < 0.5) return 0
  if (s.amp[3] > 1.5) return irregularHeight(x, z, t, s, full)
  const sp = Math.max(footReach(x, z, s.foot, s.half), 0)
  let h = s.amp[0] * Math.exp(-(sp * sp) / (ENTRY.push.width * ENTRY.push.width))
  if (!full) return h
  if (sp < ENTRY.lap.reach * 3) h += s.amp[1] * Math.exp(-sp / ENTRY.lap.reach) * Math.sin(LAP_K * sp - ENTRY.lap.omega * t + lapPhase(x, z))
  if (s.amp[2] > 0) {
    const r = footReach(x, z, s.ringAt, s.half)
    if (r > 0 && r < ENTRY.ring.max) {
      const f = (r / ENTRY.ring.max) * (ENTRY.ring.samples - 1)
      const i = Math.floor(f)
      const e = s.ring[i] + (s.ring[Math.min(i + 1, ENTRY.ring.samples - 1)] - s.ring[i]) * (f - i)
      h += s.amp[2] * e * (s.amp[3] > 1.5 ? 1 : Math.sin(RING_K * r - RING_OMEGA * t)) * smooth(0, 0.04, r)
    }
  }
  return h
}

/**
 * The reaction's second form (amp[3] 2, driven by ./splash): no clean shapes anywhere.
 * - The depression hugs the hull's elongated footprint, its depth and width varying irregularly along it.
 * - Each ripple front spreads out from the footprint where the hull went in, faster along its length than across it,
 *   its line wavering, and broken into partial arcs with gaps between them (the second front more broken than the
 *   first); its trough is half as deep as its crest, so it never reads as a dark ring.
 */
export const IRREGULAR = { dip: 0.15, front: 0.06, reach: 1.0, gaps: [0.3, 0.52] as const }

/** A smooth irregularity between 0 and 1 over a footprint's own axes (u along it, v across it, m). */
export function wobble(u: number, v: number) {
  return 0.5 + 0.5 * (0.55 * Math.sin(6.1 * u + 1.3) * Math.sin(4.7 * v - 0.4) + 0.45 * Math.sin(9.7 * (u - v) + 2.1))
}

/** How much of ripple front k shows at angle a around the footprint (0–1): partial arcs with gaps between them. */
export function frontArcs(a: number, k: number) {
  const n = 0.5 + 0.5 * (0.6 * Math.sin(3 * a + 1.1 + 2.7 * k) + 0.4 * Math.sin(7 * a + 0.3 + 1.9 * k + 0.8 * Math.sin(2 * a + k)))
  return smooth(IRREGULAR.gaps[k], IRREGULAR.gaps[k] + 0.2, n)
}

/** One front's profile across it at x (m, positive ahead): a crest ahead, a trough half as deep behind. */
export function frontProfile(x: number, width: number) {
  const u = x / width
  return u * Math.exp(0.5 - 0.5 * u * u) * (u < 0 ? 0.5 : 1)
}

function irregularHeight(x: number, z: number, t: number, s: EntrySurface, full: boolean) {
  let h = 0
  const sp = Math.max(footReach(x, z, s.foot, s.half), 0)
  if (sp < 0.6) {
    const dx = x - s.foot[0]
    const dz = z - s.foot[1]
    const u = dx * s.foot[2] + dz * s.foot[3]
    const v = -dx * s.foot[3] + dz * s.foot[2]
    const w = IRREGULAR.dip * (0.75 + 0.5 * wobble(1.3 * v + 2, 0.7 * u))
    h += s.amp[0] * (0.35 + 0.65 * wobble(u, v)) * Math.exp(-(sp * sp) / (w * w))
    if (!full) return h
    if (sp < ENTRY.lap.reach * 3) h += s.amp[1] * Math.exp(-sp / ENTRY.lap.reach) * Math.sin(LAP_K * sp - ENTRY.lap.omega * t + lapPhase(x, z))
  } else if (!full) return 0
  if (s.front[1] <= 0 && s.front[3] <= 0) return h
  const r = footReach(x, z, s.ringAt, s.half)
  if (r <= 0 || r > IRREGULAR.reach) return h
  const dx = x - s.ringAt[0]
  const dz = z - s.ringAt[1]
  const a = Math.atan2((-dx * s.ringAt[3] + dz * s.ringAt[2]) / s.half[1], (dx * s.ringAt[2] + dz * s.ringAt[3]) / s.half[0])
  const sa = Math.sin(a)
  const rr = r * (1 + 0.35 * sa * sa) + 0.025 * Math.sin(3 * a + 1.7) + 0.015 * Math.sin(5 * a - 0.4)
  for (let k = 0; k < 2; k++) {
    const R = s.front[2 * k]
    const A = s.front[2 * k + 1]
    if (A <= 0) continue
    const width = IRREGULAR.front * (0.75 + 0.25 * (1 + Math.sin(4 * a + 2.3 * k + 1)))
    if (Math.abs(rr - R) > 3 * width) continue
    h += A * frontArcs(a, k) * frontProfile(rr - R, width) * smooth(0, 0.04, r)
  }
  return h
}

/** The most entryHeight can add anywhere (m). */
export const ENTRY_MAX_HEIGHT = ENTRY.push.amp + ENTRY.lap.amp + ENTRY.ring.amp

const g = (v: number) => (Number.isInteger(v) ? v.toFixed(1) : String(+v.toPrecision(7)))

/** entryHeight, its broad rim alone and its slope in GLSL (needs the env uniforms uEntry* and uTime): the same numbers. */
export const ENTRY_GLSL = /* glsl */ `
const int ENTRY_RING_N = ${ENTRY.ring.samples};
float entryReach(vec2 p, vec4 at) {
  vec2 d = p - at.xy;
  vec2 l = vec2(dot(d, at.zw), dot(d, vec2(-at.w, at.z))) / uEntryHalf;
  vec2 l2 = l * l;
  float rho = sqrt(sqrt(dot(l2, l2)));
  float r = length(d);
  return r - r / max(rho, 1e-3);
}
// the broad rim the hull pushes up: the part of the reaction the water mesh carries
// the second form (uEntryAmp.w 2, see IRREGULAR): the depression hugging the footprint, irregular along it
float entryWobble(float u, float v) {
  return 0.5 + 0.5 * (0.55 * sin(6.1 * u + 1.3) * sin(4.7 * v - 0.4) + 0.45 * sin(9.7 * (u - v) + 2.1));
}
float entryDip2(vec2 p) {
  float sp = max(entryReach(p, uEntryFoot), 0.0);
  if (sp >= 0.6) return 0.0;
  vec2 d = p - uEntryFoot.xy;
  float u = dot(d, uEntryFoot.zw);
  float v = dot(d, vec2(-uEntryFoot.w, uEntryFoot.z));
  float w = ${g(IRREGULAR.dip)} * (0.75 + 0.5 * entryWobble(1.3 * v + 2.0, 0.7 * u));
  return uEntryAmp.x * (0.35 + 0.65 * entryWobble(u, v)) * exp(-(sp * sp) / (w * w));
}
// and its ripple fronts: partial arcs with gaps, spreading faster along the footprint than across it
float entryFronts(vec2 p) {
  if (uEntryFront.y <= 0.0 && uEntryFront.w <= 0.0) return 0.0;
  float r = entryReach(p, uEntryRingAt);
  if (r <= 0.0 || r > ${g(IRREGULAR.reach)}) return 0.0;
  vec2 d = p - uEntryRingAt.xy;
  float a = atan(dot(d, vec2(-uEntryRingAt.w, uEntryRingAt.z)) / uEntryHalf.y, dot(d, uEntryRingAt.zw) / uEntryHalf.x);
  float sa = sin(a);
  float rr = r * (1.0 + 0.35 * sa * sa) + 0.025 * sin(3.0 * a + 1.7) + 0.015 * sin(5.0 * a - 0.4);
  float h = 0.0;
  for (int k = 0; k < 2; k++) {
    float fk = float(k);
    float R = k == 0 ? uEntryFront.x : uEntryFront.z;
    float A = k == 0 ? uEntryFront.y : uEntryFront.w;
    if (A <= 0.0) continue;
    float width = ${g(IRREGULAR.front)} * (0.75 + 0.25 * (1.0 + sin(4.0 * a + 2.3 * fk + 1.0)));
    float x = rr - R;
    if (abs(x) > 3.0 * width) continue;
    float n = 0.5 + 0.5 * (0.6 * sin(3.0 * a + 1.1 + 2.7 * fk) + 0.4 * sin(7.0 * a + 0.3 + 1.9 * fk + 0.8 * sin(2.0 * a + fk)));
    float gap = k == 0 ? ${g(IRREGULAR.gaps[0])} : ${g(IRREGULAR.gaps[1])};
    float u = x / width;
    h += A * smoothstep(gap, gap + 0.2, n) * u * exp(0.5 - 0.5 * u * u) * (u < 0.0 ? 0.5 : 1.0);
  }
  return h * smoothstep(0.0, 0.04, r);
}
float entryPush(vec2 p) {
  if (uEntryAmp.w < 0.5) return 0.0;
  if (uEntryAmp.w > 1.5) return entryDip2(p);
  float sp = max(entryReach(p, uEntryFoot), 0.0);
  return uEntryAmp.x * exp(-(sp * sp) / ${g(ENTRY.push.width * ENTRY.push.width)});
}
float entryHeight(vec2 p) {
  if (uEntryAmp.w < 0.5) return 0.0;
  if (uEntryAmp.w > 1.5) {
    float h2 = entryDip2(p) + entryFronts(p);
    float sp2 = max(entryReach(p, uEntryFoot), 0.0);
    if (sp2 < ${g(ENTRY.lap.reach * 3)}) {
      float phase2 = 2.6 * sin(8.3 * p.x + 1.3) + 2.2 * sin(6.1 * p.y - 0.7) + 1.5 * sin(5.2 * (p.x + p.y));
      h2 += uEntryAmp.y * exp(-sp2 / ${g(ENTRY.lap.reach)}) * sin(${g(LAP_K)} * sp2 - ${g(ENTRY.lap.omega)} * uTime + phase2);
    }
    return h2;
  }
  float sp = max(entryReach(p, uEntryFoot), 0.0);
  float h = uEntryAmp.x * exp(-(sp * sp) / ${g(ENTRY.push.width * ENTRY.push.width)});
  if (sp < ${g(ENTRY.lap.reach * 3)}) {
    float phase = 2.6 * sin(8.3 * p.x + 1.3) + 2.2 * sin(6.1 * p.y - 0.7) + 1.5 * sin(5.2 * (p.x + p.y));
    h += uEntryAmp.y * exp(-sp / ${g(ENTRY.lap.reach)}) * sin(${g(LAP_K)} * sp - ${g(ENTRY.lap.omega)} * uTime + phase);
  }
  if (uEntryAmp.z > 0.0) {
    float r = entryReach(p, uEntryRingAt);
    if (r > 0.0 && r < ${g(ENTRY.ring.max)}) {
      float f = r / ${g(ENTRY.ring.max)} * float(ENTRY_RING_N - 1);
      int i = int(floor(f));
      float e = mix(uEntryRing[i], uEntryRing[min(i + 1, ENTRY_RING_N - 1)], fract(f));
      h += uEntryAmp.z * e * (uEntryAmp.w > 1.5 ? 1.0 : sin(${g(RING_K)} * r - ${g(RING_OMEGA)} * uTime)) * smoothstep(0.0, 0.04, r);
    }
  }
  return h;
}
// its slope (dh/dx, dh/dz), for the surface's normal; nothing away from the sub
vec2 entrySlope(vec2 p) {
  if (uEntryAmp.w < 0.5) return vec2(0.0);
  float reach = max(uEntryHalf.x, uEntryHalf.y) * 1.42 + ${g(Math.max(ENTRY.ring.max, IRREGULAR.reach) + 0.1)};
  if (distance(p, uEntryFoot.xy) > reach && distance(p, uEntryRingAt.xy) > reach) return vec2(0.0);
  const float e = 0.008;
  return vec2(entryHeight(p + vec2(e, 0.0)) - entryHeight(p - vec2(e, 0.0)), entryHeight(p + vec2(0.0, e)) - entryHeight(p - vec2(0.0, e))) / (2.0 * e);
}
`

/** One bubble: everything about it is fixed when the entry is set up (its seed decides it). */
export interface Bubble {
  /** the visual progress it is released at */
  vp: number
  /** where it starts, in the world: on the sub's path pose at that progress */
  start: Vector3
  /** radius (m), and how far it rises per unit of visual progress (m) */
  r: number
  rise: number
  /** a slight drift as it rises (m sideways per m risen), and its wobble: amplitude (m), rate (rad/s), phase */
  driftX: number
  driftZ: number
  wobble: number
  rate: number
  phase: number
}

/** Draw data for the shown bubbles: x, y, z, radius each, then alpha and size class (0 micro, 1 small, 2 medium). */
export interface BubbleFrame {
  data: Float32Array
  look: Float32Array
  /** which bubble each is (its index in Entry.bubbles) */
  ids: Int32Array
  count: number
  /** shown bubbles at or above the moving surface (there must never be any) */
  above: number
}

/**
 * The entry, set up for one framing (the stage worlds) of the sub's points: when it touches, goes under and settles,
 * the source of the ring, and every bubble.
 */
export class Entry {
  readonly profile: EntryProfile
  readonly sources: AirSource[]
  readonly bubbles: Bubble[] = []
  private readonly lo: Float32Array
  private readonly hi: Float32Array
  private readonly foot: ReturnType<typeof footprintOf>
  private readonly ringAt: [number, number, number, number]
  /** the lowest point's height at the Hero: foam never forms before the sub has left it */
  private readonly heroLow: number
  private readonly frame: BubbleFrame

  constructor(worlds: readonly StageWorld[], points: readonly Vector3[], ducts: readonly Vector3[]) {
    const n = Math.round(END / STEP) + 1
    this.lo = new Float32Array(n)
    this.hi = new Float32Array(n)
    this.foot = footprintOf(points)
    const sources = airSources(points, ducts)
    const under = sources.map(() => 0)
    const w = emptyWorld()
    const v = new Vector3()
    let contact = 0
    let topUnder = 0
    let cameraUnder = 0
    let settle = 0
    const end = stageWorld(worlds, END, emptyWorld())
    for (let i = 0; i < n; i++) {
      const vp = i * STEP
      stageWorld(worlds, vp, w)
      let lo = Infinity
      let hi = -Infinity
      for (const p of points) {
        v.copy(p).applyQuaternion(w.q).add(w.sub)
        lo = Math.min(lo, v.y)
        hi = Math.max(hi, v.y)
      }
      this.lo[i] = lo
      this.hi[i] = hi
      if (i > 0) {
        if (!contact && lo <= 0) contact = vp - STEP * (lo / (lo - this.lo[i - 1]))
        if (!topUnder && hi <= 0) topUnder = vp - STEP * (hi / (hi - this.hi[i - 1]))
      }
      if (!cameraUnder && w.camY <= 0) cameraUnder = vp
      if (!settle && w.sub.distanceTo(end.sub) < 1e-9 && w.q.angleTo(end.q) < 1e-9) settle = vp
      sources.forEach((s, k) => {
        if (!under[k] && v.copy(s.at).applyQuaternion(w.q).add(w.sub).y <= 0) under[k] = vp
      })
    }
    this.profile = { contact, topUnder, cameraUnder, settle }
    this.heroLow = this.lo[0]
    this.sources = sources.map((s, k) => ({ ...s, under: under[k] || topUnder }))
    this.ringAt = this.footAt(pathMatrix(worlds, contact))

    // every bubble, from its seed: which place, when, where on it, how big
    const B = ENTRY.bubbles
    this.sources.forEach((s, k) => {
      const count = s.kind === 'frame' ? B.perFrame : B.perDuct
      const from = Math.max(s.under + B.delay, cameraUnder - B.beforeCamera)
      const to = Math.max(from + 0.02, B.lastRelease - 0.004 * k)
      for (let j = 0; j < count; j++) {
        const h = (salt: number) => hash(k * 131 + j, salt)
        // released over the place's window in short pulses of a few bubbles (so they rise in loose strings), each
        // pulse and each bubble in it jittered so they never come out evenly spaced
        const pulses = Math.ceil(count / 4)
        const pulse = Math.floor(j / 4)
        const u = Math.min(1, Math.max(0, (pulse + 0.3 + 0.5 * (hash(k * 131 + pulse, 99) - 0.5)) / pulses + ((j % 4) + h(1)) * 0.001 / (to - from)))
        const vp = from + u * (to - from)
        // sizes as they read at this distance (~3 m, where a real microbubble would be under a pixel): mostly tiny
        const size = h(2)
        const r = size < 0.82 ? 0.001 + 0.0008 * h(3) : size < 0.96 ? 0.0019 + 0.0011 * h(3) : 0.0034 + 0.0014 * h(3)
        // smaller bubbles rise more slowly (all a little faster than real, so the plume clears within the dive)
        const rise = r < 0.0018 ? 2.4 + 1.6 * h(4) : r < 0.0031 ? 4.5 + 2 * h(4) : 8 + 3 * h(4)
        const a = 2 * Math.PI * h(5)
        const d = s.spread * Math.sqrt(h(6))
        const start = new Vector3(s.at.x + d * Math.cos(a), s.at.y + 0.004, s.at.z + d * Math.sin(a)).applyMatrix4(pathMatrix(worlds, vp))
        this.bubbles.push({
          vp, start, r, rise,
          driftX: 0.05 * (h(7) - 0.5), driftZ: 0.05 * (h(8) - 0.5),
          wobble: (r < 0.0018 ? 0.0006 : 0.0015) + 0.001 * h(9), rate: 5 + 6 * h(10), phase: 2 * Math.PI * h(11),
        })
      }
    })
    this.bubbles.sort((a, b) => a.vp - b.vp)
    const N = this.bubbles.length
    this.frame = { data: new Float32Array(N * 4), look: new Float32Array(N * 2), ids: new Int32Array(N), count: 0, above: 0 }
  }

  /** The footprint (centre x, z, long axis cos, sin) for a sub world matrix. */
  private footAt(m: Matrix4): [number, number, number, number] {
    const c = this.foot.centre.clone().applyMatrix4(m)
    const e = m.elements
    const len = Math.hypot(e[0], e[2]) || 1
    return [c.x, c.z, e[0] / len, e[2] / len]
  }

  private sample(table: Float32Array, vp: number) {
    const f = Math.min(Math.max(vp, 0), END) / STEP
    const i = Math.min(Math.floor(f), table.length - 2)
    return table[i] + (table[i + 1] - table[i]) * (f - i)
  }

  /** How much of the sub's height is under the mean surface at a visual progress (0–1). */
  submerged(vp: number) {
    const lo = this.sample(this.lo, vp)
    const hi = this.sample(this.hi, vp)
    return Math.min(1, Math.max(0, -lo / (hi - lo)))
  }

  /**
   * How hard the hull is pushing through the surface at a visual progress (0–1): from first contact, strongest when
   * it is half in, nothing once it is under.
   */
  source(vp: number) {
    if (vp <= this.profile.contact || vp >= this.profile.topUnder) return 0
    const f = this.submerged(vp)
    return Math.sqrt(4 * f * (1 - f))
  }

  /** The surface's reaction at a visual progress, for the drawn sub (its world matrix). */
  surface(vp: number, sub: Matrix4, out: EntrySurface) {
    const P = this.profile
    const s = this.source(vp)
    const R = ENTRY.ring
    const ring = vp > P.contact ? R.amp * (1 - smooth(P.topUnder + 0.06, P.topUnder + 0.1, vp)) : 0
    let any = s > 0 ? 1 : 0
    for (let i = 0; i < R.samples; i++) {
      const at = (i / (R.samples - 1)) * R.max
      const age = at / R.speed // how long ago (in visual progress) the water now this far out was pushed
      const e = ring > 0 ? (this.source(vp - age) * Math.exp(-age / R.life)) / Math.sqrt(1 + at / 0.2) : 0
      out.ring[i] = e
      if (e > 1e-3) any = 1
    }
    out.amp[0] = ENTRY.push.amp * s
    out.amp[1] = ENTRY.lap.amp * s
    out.amp[2] = any ? ring : 0
    out.amp[3] = any
    const f = this.footAt(sub)
    for (let i = 0; i < 4; i++) {
      out.foot[i] = f[i]
      out.ringAt[i] = this.ringAt[i]
    }
    out.half[0] = this.foot.half[0]
    out.half[1] = this.foot.half[1]
    // from when the highest crests can reach its lowest point (never at the Hero, where it rides clear of them)
    const reach = Math.min(ENTRY.foamReach, this.heroLow - 0.002)
    out.foam = smooth(reach, 0, this.sample(this.lo, vp)) * (1 - smooth(P.topUnder, P.topUnder + 0.006, vp))
    return out
  }

  /**
   * The bubbles at a visual progress and time: each shown from its release on, rising from where it left the sub, gone
   * just below the moving surface (`height`) and, with the whole plume, before Stage 2's resting pose. `hover` is the
   * sub's own bob now: a bubble moves with it until it has left.
   */
  bubblesAt(vp: number, time: number, hover: { x: number; y: number }, height: (x: number, z: number) => number): BubbleFrame {
    const B = ENTRY.bubbles
    const out = this.frame
    out.count = 0
    out.above = 0
    const env = 1 - smooth(B.fade[0], B.fade[1], vp)
    if (env <= 0) return out
    for (let k = 0; k < this.bubbles.length; k++) {
      const b = this.bubbles[k]
      if (b.vp > vp) break // sorted by release
      const age = vp - b.vp
      const form = smooth(0, B.form, age)
      const carried = 1 - smooth(0, B.detach, age)
      const risen = b.rise * age
      const wob = b.wobble * Math.sin(b.rate * time + b.phase)
      const x = b.start.x + b.driftX * risen + wob + hover.x * carried
      const z = b.start.z + b.driftZ * risen + wob * 0.6
      const y = b.start.y + risen + hover.y * carried
      const r = b.r * (0.6 + 0.4 * form)
      const gap = height(x, z) - (y + r)
      if (gap <= B.surfaceGap) continue
      const alpha = form * env * smooth(B.surfaceGap, B.surfaceFade, gap)
      if (alpha <= 0.002) continue
      const o = out.count++
      out.data[o * 4] = x
      out.data[o * 4 + 1] = y
      out.data[o * 4 + 2] = z
      out.data[o * 4 + 3] = r
      out.look[o * 2] = alpha
      out.look[o * 2 + 1] = b.r < 0.0018 ? 0 : b.r < 0.0031 ? 1 : 2
      out.ids[o] = k
    }
    return out
  }
}

/** The sub's world matrix on the approved path at a visual progress (no hover). */
function pathMatrix(worlds: readonly StageWorld[], vp: number) {
  const w = stageWorld(worlds, vp, emptyWorld())
  return new Matrix4().compose(w.sub, w.q, new Vector3(1, 1, 1))
}
