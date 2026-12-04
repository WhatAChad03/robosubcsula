/**
 * The ocean surface for the homepage's dive, in metres (the sub is ~1 m long). World axes are three.js/glTF ones:
 * +Y is up (Blender's +Z after the glTF export), so the water is the horizontal XZ plane at y = 0.
 *
 * A sum of eight small Gerstner waves in varied directions, with deep-water dispersion. The same
 * numbers drive the vertex shader (generated below as GLSL) and the CPU-side checks, so the clearance the sub keeps
 * above the crests is computed from exactly the surface that is drawn.
 */

export interface Wave {
  /** travel direction, degrees from +Z (toward the viewer) */
  heading: number
  /** wavelength, m */
  length: number
  /** amplitude, m */
  amp: number
  /** Gerstner steepness 0–1 (how much the crests sharpen) */
  q: number
  /** phase offset, rad (so the crests do not all line up at the origin) */
  phase: number
}

export const WAVES: readonly Wave[] = [
  { heading: 8, length: 4.1, amp: 0.013, q: 0.7, phase: 0 },
  { heading: -31, length: 2.7, amp: 0.0105, q: 0.7, phase: 1.7 },
  { heading: 47, length: 1.9, amp: 0.0075, q: 0.65, phase: 4.1 },
  { heading: -14, length: 1.35, amp: 0.0055, q: 0.65, phase: 2.6 },
  { heading: 72, length: 0.95, amp: 0.004, q: 0.6, phase: 5.3 },
  { heading: -58, length: 0.7, amp: 0.003, q: 0.55, phase: 3.2 },
  { heading: 23, length: 0.5, amp: 0.002, q: 0.5, phase: 0.9 },
  { heading: -80, length: 0.36, amp: 0.0014, q: 0.45, phase: 4.7 },
]

const G = 9.81
/** Slightly slower than real deep water, so the swell reads as calm at this scale. */
export const TIME_SCALE = 0.8

/** The water mesh: a fan of rings around the camera, dense near it and sparse toward the horizon. */
export const GRID = { inner: 0.02, outer: 400, rings: 220, segments: 180, halfAngle: (80 * Math.PI) / 180 }
/** Radial spacing between rings at radius r is about r × SPACING. */
export const SPACING = Math.pow(GRID.outer / GRID.inner, 1 / GRID.rings) - 1

interface WaveTerm {
  dx: number
  dz: number
  k: number
  omega: number
  amp: number
  q: number
  phase: number
  length: number
}

export const TERMS: readonly WaveTerm[] = WAVES.map((w) => {
  const a = (w.heading * Math.PI) / 180
  const k = (2 * Math.PI) / w.length
  return { dx: Math.sin(a), dz: Math.cos(a), k, omega: Math.sqrt(G * k) * TIME_SCALE, amp: w.amp, q: w.q, phase: w.phase, length: w.length }
})

const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)))
  return t * t * (3 - 2 * t)
}

/**
 * How much of a wave the mesh can carry at radius r: waves shorter than ~6 vertex spacings fade out, so the far
 * water never aliases (the fragment shader's fine normals take over there).
 */
export function waveFade(length: number, r: number) {
  return 1 - smooth(length / 6, length / 3, Math.max(r, GRID.inner) * SPACING)
}

/** Displacement of the rest point (x, z) at time t: [dx, dy, dz]. */
export function oceanOffset(x: number, z: number, t: number): [number, number, number] {
  const r = Math.hypot(x, z)
  let ox = 0
  let oy = 0
  let oz = 0
  for (const w of TERMS) {
    const a = w.amp * waveFade(w.length, r)
    if (a === 0) continue
    const f = w.k * (w.dx * x + w.dz * z) - w.omega * t + w.phase
    const c = Math.cos(f)
    ox += w.q * a * w.dx * c
    oz += w.q * a * w.dz * c
    oy += a * Math.sin(f)
  }
  return [ox, oy, oz]
}

/** Height of the surface above the world point (x, z): the Gerstner surface inverted with two fixed-point steps. */
export function oceanHeight(x: number, z: number, t: number) {
  let px = x
  let pz = z
  for (let i = 0; i < 2; i++) {
    const o = oceanOffset(px, pz, t)
    px = x - o[0]
    pz = z - o[2]
  }
  return oceanOffset(px, pz, t)[1]
}

/** The highest any crest can reach at radius r (all waves in phase). */
export function maxCrest(r: number) {
  let h = 0
  for (const w of TERMS) h += w.amp * waveFade(w.length, r)
  return h
}

const f = (v: number) => (Number.isInteger(v) ? v.toFixed(1) : String(+v.toPrecision(7)))

/** The same ocean in GLSL: oceanOffset / oceanNormal / oceanHeight, with the wave table baked in. */
export const OCEAN_GLSL = /* glsl */ `
const int OCEAN_N = ${TERMS.length};
const vec4 OCEAN_A[${TERMS.length}] = vec4[${TERMS.length}](${TERMS.map((w) => `vec4(${f(w.dx)}, ${f(w.dz)}, ${f(w.k)}, ${f(w.amp)})`).join(', ')});
const vec4 OCEAN_B[${TERMS.length}] = vec4[${TERMS.length}](${TERMS.map((w) => `vec4(${f(w.omega)}, ${f(w.q)}, ${f(w.phase)}, ${f(w.length)})`).join(', ')});
const float OCEAN_SPACING = ${f(SPACING)};
const float OCEAN_INNER = ${f(GRID.inner)};

float oceanFade(float len, float r) {
  return 1.0 - smoothstep(len / 6.0, len / 3.0, max(r, OCEAN_INNER) * OCEAN_SPACING);
}

vec3 oceanOffset(vec2 p, float t) {
  float r = length(p);
  vec3 o = vec3(0.0);
  for (int i = 0; i < OCEAN_N; i++) {
    vec4 A = OCEAN_A[i]; vec4 B = OCEAN_B[i];
    float a = A.w * oceanFade(B.w, r);
    if (a <= 0.0) continue; // faded out at this distance: adds nothing
    float ph = A.z * dot(A.xy, p) - B.x * t + B.z;
    float c = cos(ph);
    o.x += B.y * a * A.x * c;
    o.z += B.y * a * A.y * c;
    o.y += a * sin(ph);
  }
  return o;
}

// surface normal at the displaced point of rest position p (GPU Gems 1, ch. 1)
vec3 oceanNormal(vec2 p, float t) {
  float r = length(p);
  vec3 n = vec3(0.0, 1.0, 0.0);
  for (int i = 0; i < OCEAN_N; i++) {
    vec4 A = OCEAN_A[i]; vec4 B = OCEAN_B[i];
    float wa = A.z * A.w * oceanFade(B.w, r);
    if (wa <= 0.0) continue;
    float ph = A.z * dot(A.xy, p) - B.x * t + B.z;
    float c = cos(ph); float s = sin(ph);
    n.x -= A.x * wa * c;
    n.z -= A.y * wa * c;
    n.y -= B.y * wa * s;
  }
  return normalize(n);
}

float oceanHeight(vec2 xz, float t) {
  vec2 p = xz;
  p = xz - oceanOffset(p, t).xz;
  p = xz - oceanOffset(p, t).xz;
  return oceanOffset(p, t).y;
}
`
