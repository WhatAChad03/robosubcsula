import { STAGES } from './poses'

/**
 * Stage 3's mid-water sunlight: two or three broad, soft shafts coming down from above and behind the sub: the water
 * between the lens and what it sees, lit by them. The two passes that already show the water at Stage 3 (the backdrop
 * and the surface seen from below) add it as their last step (no geometry, no extra pass, no extra draw call), so it
 * sits behind the sub and never over it, and nothing is computed while it is off.
 *
 * The shafts are parallel in the water, so seen from the camera they fan out from one vanishing point above the frame
 * (`source`); each is a soft band of angle about that point, aimed through a point on the Stage 3 screen (`at`, as
 * fractions of the screen, y down). Their edges wander along their length and their light swells and strands inside,
 * all drifting very slowly on the scene clock, never on the scroll. The camera never turns in the water, so the same
 * directions land on the same screen points throughout Stages 2–4.
 *
 * Only the visual progress turns them on (stage3Sunlight): exactly 0 through vp 0.30, in over the Stage 2 → 3 descent,
 * full only near the settled Stage 3 pose, out over the Stage 3 → 4 descent and exactly 0 again before Stage 4's rest.
 */
export const SUNLIGHT = {
  /** fade in over the Stage 2 → 3 descent (its move is vp 0.295–0.455), full only as the sub settles */
  in: [0.3, 0.45],
  /** fade out over the Stage 3 → 4 descent (its move begins at vp 0.545), gone before Stage 4's rest (0.705) */
  out: [0.56, 0.69],
  /** the shafts' vanishing point on the Stage 3 screen (fractions; y < 0 is above the top edge) */
  source: { x: 0.9, y: -1.7 },
  /**
   * each shaft: the screen point it passes through, its half-width there (fraction of the screen height), how strong
   * (the strongest 1) and its drift (rad of angle about the source, s)
   */
  shafts: [
    // the strongest, just above and behind the sub
    { at: { x: 0.74, y: 0.34 }, width: 0.13, strength: 1, drift: { amp: 0.012, period: 71, phase: 0.4 } },
    // a weaker one on the far right
    { at: { x: 0.97, y: 0.36 }, width: 0.085, strength: 0.55, drift: { amp: 0.01, period: 53, phase: 2.1 } },
    // and a faint one between the sub and the copy, its lower part fading out before it reaches the text
    { at: { x: 0.53, y: 0.3 }, width: 0.07, strength: 0.32, drift: { amp: 0.009, period: 89, phase: 4.3 } },
  ],
  /** the light the strongest shaft adds at its core, as a share of the water's own colour there */
  gain: 0.3,
  /** the copy's side stays calm: the shafts are cut to `floor` left of screen x calm[0], in full right of calm[1] */
  calm: [0.3, 0.5],
  floor: 0.12,
} as const

const FOV = STAGES[2].camera.fov

function smooth(e0: number, e1: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)))
  return t * t * (3 - 2 * t)
}

/** How much of Stage 3's sunlight shows at a visual progress: 0–1, exactly 0 outside Stage 3's span, exactly 1 in it. */
export function stage3Sunlight(vp: number) {
  const on = smooth(SUNLIGHT.in[0], SUNLIGHT.in[1], vp)
  const off = smooth(SUNLIGHT.out[0], SUNLIGHT.out[1], vp)
  const v = Math.round(on * (1 - off) * 1000) / 1000
  return v === 0 ? 0 : v
}

/**
 * Where the shafts are for the shaders, at a screen aspect: the vanishing point as the tangents of the view direction
 * (x right, y up), each shaft's centre angle about it (rad, 0 straight down, + toward screen right), half-width (rad),
 * strength and drift phase, and the copy side's calm (from, to) as tangents across the view.
 */
export function sunLayout(aspect: number) {
  const tanH = Math.tan((FOV * Math.PI) / 360)
  const toTan = (p: { x: number; y: number }) => [(2 * p.x - 1) * tanH * aspect, (1 - 2 * p.y) * tanH]
  const source = toTan(SUNLIGHT.source)
  const shafts = SUNLIGHT.shafts.map((s) => {
    const [x, y] = toTan(s.at)
    const rx = x - source[0]
    const ry = y - source[1]
    return [Math.atan2(rx, -ry), (s.width * 2 * tanH) / Math.hypot(rx, ry), s.strength, s.drift.phase]
  })
  const calm = SUNLIGHT.calm.map((x) => (2 * x - 1) * tanH * aspect)
  return { source, shafts, calm }
}

/** The shaft profile across its width (x in half-widths): soft, with no edge. */
const across = (x: number) => Math.exp(-1.6 * x * x)

/**
 * Reference (no noise, no drift): how much shaft light reaches a screen point at Stage 3, 0–1 of the strongest core,
 * with the calm on the copy's side. The shader adds irregular edges and internal variation on top.
 */
export function shaftWeight(sx: number, sy: number, aspect: number) {
  return shaftWeight.parts(sx, sy, aspect).reduce((a, b) => a + b, 0) * calmAt(sx)
}
shaftWeight.parts = (sx: number, sy: number, aspect: number) => {
  const { source, shafts } = sunLayout(aspect)
  const tanH = Math.tan((FOV * Math.PI) / 360)
  const x = (2 * sx - 1) * tanH * aspect - source[0]
  const y = (1 - 2 * sy) * tanH - source[1]
  const a = Math.atan2(x, -y)
  // (worst case for the edges: each shaft taken as wide as its edge wobble lets it reach)
  return shafts.map(([c, w, s]) => s * across(Math.max(0, Math.abs(a - c) - EDGE_WOBBLE * w) / w) * down(y + source[1]))
}
/** how far (in half-widths) a shaft's edge wanders either way */
const EDGE_WOBBLE = 0.45
/** dimmer toward the bottom of the frame (the light is spent with depth); y the tangent up from the view axis */
const down = (y: number) => 0.2 + 0.8 * smooth(-0.35, 0.25, y)
const calmAt = (sx: number) => SUNLIGHT.floor + (1 - SUNLIGHT.floor) * smooth(SUNLIGHT.calm[0], SUNLIGHT.calm[1], sx)

const f = (n: number) => n.toFixed(5)

/** Stage 3's sunlight uniforms (with the env uniforms). */
export const SUNLIGHT_UNIFORMS_GLSL = /* glsl */ `
uniform float uSun; // how much of Stage 3's sunlight shows (see ./sunlight), 0 outside Stage 3
uniform vec2 uSunSource; // the shafts' vanishing point, tangents of the view direction (x right, y up)
uniform vec4 uSunShaft[${SUNLIGHT.shafts.length}]; // each: centre angle about it (rad), half-width (rad), strength, drift phase
uniform vec2 uSunCalm; // the copy side's calm: from, to, as tangents across the view
`

/** Stage 3's shafts in GLSL (needs uTime and vnoise; only called while uSun > 0). */
export const SUNLIGHT_GLSL = /* glsl */ `
// how much shaft light (0–1 of the strongest core) reaches a view direction (the camera never turns in the water, so a
// direction is a fixed place on the screen: the copy's side is kept calm by direction too)
float sunShafts(vec3 dir) {
  vec2 p = dir.xy / max(-dir.z, 0.05);
  vec2 rel = p - uSunSource;
  float r = length(rel);
  float a = atan(rel.x, -rel.y);
  float s = 0.0;
  ${SUNLIGHT.shafts.map((sh, k) => /* glsl */ `{
    vec4 q = uSunShaft[${k}];
    float drift = ${f(sh.drift.amp)} * sin(uTime * ${f((2 * Math.PI) / sh.drift.period)} + q.w);
    // feathered, irregular edges: where the edge sits wanders along the shaft and, very slowly, in time
    float wob = (0.65 * vnoise(vec2(r * 6.0 - uTime * 0.021, ${f(k * 17.3)})) + 0.35 * vnoise(vec2(r * 17.0 + uTime * 0.015, ${f(k * 17.3 + 40.0)})) - 0.5)
              * ${f(2 * EDGE_WOBBLE)} * q.y;
    float x = (a - q.x - drift - wob) / q.y;
    float body = exp(-1.6 * x * x);
    // inside: soft strands along its length and slow swells and gaps of light down it
    float strands = 0.6 + 0.4 * vnoise(vec2(x * 3.4 + ${f(k * 5.1)}, r * 0.9 - uTime * 0.017));
    float swell = 0.55 + 0.45 * vnoise(vec2(r * 2.6 + uTime * 0.013, ${f(k * 9.7 + 3.0)} + x * 0.6));
    s += q.z * body * strands * swell;
  }`).join('\n  ')}
  float down = 0.2 + 0.8 * smoothstep(-0.35, 0.25, p.y);
  float calm = ${f(SUNLIGHT.floor)} + ${f(1 - SUNLIGHT.floor)} * smoothstep(uSunCalm.x, uSunCalm.y, p.x);
  return s * down * calm * uSun;
}
// the light the shafts add to the underwater colour c in a direction
vec3 sunlight(vec3 c, vec3 dir) { return mix(c, uShallow, 0.35) * (${f(SUNLIGHT.gain)} * sunShafts(dir)); }
`
