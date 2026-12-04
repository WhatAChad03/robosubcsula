/**
 * The camera crossing the water surface in the homepage's dive (heights in m, relative to the mean water level).
 *
 * The crossing is driven by the camera's height alone, so a camera paused anywhere in it stays steady while the waves
 * keep moving:
 * - near the surface the waves within about 1.5 m of the camera settle toward the mean level, to nothing at the lens (the
 *   camera-safe zone), so no crest can rise in front of the lens, pass through it or turn into a foreground wall;
 * - near the surface (|camera y| < safeFrom) what the camera sees where the water mesh does not cover is traced per
 *   pixel through the real, moving surface (traceSurface) and shaded as the mesh shades it, so the air/water boundary
 *   follows the waves in perspective. Within ±clear, where the mesh could reach the near plane, the mesh is not drawn
 *   at all and the traced view is the whole picture;
 * - the picture goes from the view in the air to the view in the water in one brief, soft lens crossing (CROSS): a
 *   broad feathered band that rises up the screen while the lens is within ±CROSS.band of the moving surface over it.
 *   The backdrop, the surface, the traced views and the sub's water treatment all take the same mask (crossWet), and
 *   the finished picture is bent and softened inside the band only. Near the surface the two views are the ones traced
 *   from just above and just below it; toward the edges of the traced stretch the other side's view hands over to its
 *   far view (traceFar), which takes over outside it. The lens's wetness (±wet) still fades the underside back in.
 */
export const CROSSING = { safeFrom: 0.07, safeTo: 0.13, blend: 0.06, clear: 0.015, hole: 0.06, lift: 0.003, wet: 0.1, handOver: 0.045 }

/**
 * The camera-safe zone: waves are untouched beyond outer and grow smoothly from nothing at the lens (inner 0: there is
 * no perfectly flat disc around the camera, whose far edge would show as a straight line at the horizon).
 */
export const SAFE_ZONE = { inner: 0, outer: 1.5 }

function smooth(e0: number, e1: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)))
  return t * t * (3 - 2 * t)
}

/** How much of the wave height is left at distance r from the camera, for a camera-safe weight `safe` (0–1). */
export function safeFactor(r: number, safe: number) {
  return 1 - safe * (1 - smooth(SAFE_ZONE.inner, SAFE_ZONE.outer, r))
}

/**
 * How wet the lens is (0 dry, 1 under), from its height `camY` over the moving surface's height right over it
 * (`surface`): half wet at the surface, smooth across ±CROSSING.wet.
 */
export function cameraWetness(camY: number, surface: number) {
  return 1 - smooth(-CROSSING.wet, CROSSING.wet, camY - surface)
}

/**
 * How much of the water surface's own look shows (its reflection and its solid-looking body), for a lens wetness: all
 * of it away from the surface (wetness 0 or 1), none with the lens at the surface (0.5), fading smoothly on the
 * wetness alone in between, so the surface never fills the picture as a pale sheet while the lens nears it; what is
 * left in its place is the water seen through it. Its underside comes back only once the lens is mostly wet, so it
 * does not brighten the picture again while the view from above is still fading out.
 */
export function surfaceVisibility(wet: number) {
  return wet <= 0.5 ? 1 - smooth(0, 0.45, wet) : smooth(0.6, 1, wet)
}

/**
 * The lens crossing the surface, as the picture shows it: one brief, soft crossing. While the lens is within ±band (m)
 * of the moving surface over it, the picture goes from the view in the air to the view in the water through a broad,
 * feathered, wavy band that rises up the screen (the lens dips into the water from the bottom); outside it the picture
 * is wholly one view. feather: half the band's height (in screen heights); wave: how far it wavers (screen heights);
 * waves: its ripples along the screen (wavenumber per screen height, speed rad/s, phase, share).
 */
export const CROSS = {
  band: 0.04,
  feather: 0.3,
  wave: 0.025,
  waves: [[4.3, 1.3, 0, 0.5], [9.7, -1.9, 1.1, 0.33], [21.1, 2.6, 2.3, 0.17]] as [number, number, number, number][],
}

/** How far through the crossing the lens is (0 wholly in the air – 1 wholly in the water), from its height over the surface. */
export function crossProgress(camY: number, surface: number) {
  return Math.min(1, Math.max(0, (CROSS.band - (camY - surface)) / (2 * CROSS.band)))
}

/** The height on the screen (0 bottom – 1 top) of the middle of the crossing band, for a progress through it. */
export function crossLevel(progress: number) {
  const reach = CROSS.feather + CROSS.wave
  return -reach + progress * (1 + 2 * reach)
}

/**
 * How much of the view in the water shows at a point of the screen (u, v: 0–1 from the bottom left), for the screen's
 * aspect (width / height), time t (s) and progress through the crossing: 0 above the band, 1 below it.
 */
export function crossMask(u: number, v: number, aspect: number, t: number, progress: number) {
  let d = 0
  for (const [k, w, ph, a] of CROSS.waves) d += a * Math.sin(k * u * aspect + w * t + ph)
  const y = crossLevel(progress)
  return 1 - smooth(y - CROSS.feather, y + CROSS.feather, v + CROSS.wave * d)
}

const g = (v: number) => (Number.isInteger(v) ? v.toFixed(1) : String(+v.toPrecision(7)))

/** crossMask in GLSL, per fragment (uCrossY: crossLevel of this frame; uScreen: the drawing buffer's size, px). */
export const CROSS_GLSL = /* glsl */ `
float crossWet(vec2 frag) {
  if (uCrossY <= ${g(crossLevel(0) + 1e-6)}) return 0.0;
  if (uCrossY >= ${g(crossLevel(1) - 1e-6)}) return 1.0;
  vec2 uv = frag / uScreen;
  float x = uv.x * uScreen.x / uScreen.y;
  float d = ${CROSS.waves.map(([k, w, ph, a]) => `${g(a)} * sin(${g(k)} * x + ${g(w)} * uTime + ${g(ph)})`).join(' + ')};
  return 1.0 - smoothstep(uCrossY - ${g(CROSS.feather)}, uCrossY + ${g(CROSS.feather)}, uv.y + ${g(CROSS.wave)} * d);
}
`

/**
 * Everything the water's look needs to know about the camera's height (see the shaders' uniforms); `surface` is the
 * moving surface's height over the lens (it settles to the mean level near it, see safeFactor).
 */
export function crossingState(camY: number, surface = 0) {
  const a = Math.abs(camY)
  const wet = cameraWetness(camY, surface)
  return {
    /** the camera-safe zone's weight */
    safe: 1 - smooth(CROSSING.safeFrom, CROSSING.safeTo, a),
    /** how wet the lens is: what the whole picture blends on, from the view in the air (0) to that in the water (1) */
    wet,
    /** the sub's surroundings: 1 seen through air, 0 through water */
    camAir: 1 - wet,
    /** how much of the surface's own look shows (see surfaceVisibility) */
    surfaceVis: surfaceVisibility(wet),
    /** which side of the surface the camera sees (the surface is fully faded where this flips) */
    side: camY > 0 ? 1 : 0,
    /** the surface's top is drawn while this is above 0 (the traced view of the same surface takes over below it) */
    topW: smooth(CROSSING.clear, CROSSING.blend, camY),
    /** its underside is drawn while this is above 0 */
    botW: smooth(CROSSING.clear, CROSSING.blend, -camY),
    /** radius kept clear around the lens (0 = none) */
    hole: a < CROSSING.clear ? CROSSING.hole : 0,
    /** 1 while the surroundings are traced through the moving surface */
    trace: a < CROSSING.safeFrom ? 1 : 0,
    /** the traced view: 1 from just above the surface, 0 from just below, blended in between (by the wetness) */
    traceAir: 1 - wet,
    /** how far the traced view from the camera's other side has handed over to that side's far view (1 at the edges) */
    traceFar: smooth(CROSSING.handOver, CROSSING.safeFrom, a),
    /** the heights the two traced views are seen from: the camera's own, kept just off the mean level */
    traceAbove: Math.max(camY, CROSSING.lift),
    traceBelow: Math.min(camY, -CROSSING.lift),
  }
}

/**
 * How the tracer walks a sightline: in steps that grow with distance (the waves the
 * surface carries grow with distance too, see ocean.waveFade), up to `far` m. Where the sightline comes within `graze` m
 * of the surface between two steps (skimming a crest), the closest point is searched for (`search` thirds, at most
 * `searches` times per sightline), so a crossing between steps is not missed; a crossing is refined by halving. Before
 * any wave is evaluated, the stretch the sightline cannot reach the surface in is skipped: no wave rises above
 * crest × safeFactor(r), which is tiny near the lens.
 */
export const TRACE = { far: 10, grow: 1.15, minStep: 0.04, steps: 30, refine: 5, graze: 0.006, search: 5, searches: 2 }

/**
 * The first distance along ro + t·dir at which the sightline crosses the surface `height` (−1 if it does not within
 * TRACE.far), for a sightline starting on `side` (1 in the air, −1 in the water): only the stretch of it within reach of
 * a crest is walked. The same steps as the GLSL (TRACE_GLSL).
 */
export function traceSurface(ro: [number, number, number], dir: [number, number, number], side: number, height: (x: number, z: number) => number, crest: number) {
  let t0 = 0
  let t1 = TRACE.far
  if (Math.abs(dir[1]) > 1e-6) {
    const ta = (crest - ro[1]) / dir[1]
    const tb = (-crest - ro[1]) / dir[1]
    t0 = Math.max(Math.min(ta, tb), 0)
    t1 = Math.min(Math.max(ta, tb), TRACE.far)
  } else if (Math.abs(ro[1]) > crest) return -1
  if (t0 >= t1) return -1
  // skip, without evaluating any wave, the stretch where the sightline stays beyond the highest the waves can reach
  // there (a conservative bound on each step: the envelope grows with distance)
  const hz = Math.hypot(dir[0], dir[2])
  const clear = (a: number, b: number) => Math.min(side * (ro[1] + dir[1] * a), side * (ro[1] + dir[1] * b)) - crest * safeFactor(b * hz, 1)
  for (let i = 0; i < TRACE.steps && t0 < t1; i++) {
    const n = Math.min(Math.max(t0 * TRACE.grow, t0 + TRACE.minStep), t1)
    if (clear(t0, n) <= 0) break
    t0 = n
  }
  if (t0 >= t1) return -1
  const f = (t: number) => side * (ro[1] + dir[1] * t - height(ro[0] + dir[0] * t, ro[2] + dir[2] * t))
  // halving between a point still on the camera's side (a) and one past the surface (b)
  const refine = (a: number, b: number) => {
    for (let k = 0; k < TRACE.refine; k++) {
      const m = 0.5 * (a + b)
      if (f(m) < 0) b = m
      else a = m
    }
    return b
  }
  let ta = t0
  let da = f(t0)
  if (da < 0) return t0
  let tb = t0
  let db = da
  let t = t0
  let searches = 0
  for (let i = 0; i < TRACE.steps; i++) {
    t = Math.min(Math.max(t * TRACE.grow, t + TRACE.minStep), t1)
    const d = f(t)
    if (d < 0) return refine(tb, t)
    if (db < da && db <= d && db < TRACE.graze && searches < TRACE.searches) {
      searches++
      // the sightline skims the surface around tb: search the stretch for its closest point
      let lo = ta
      let hi = t
      for (let k = 0; k < TRACE.search; k++) {
        const m1 = lo + (hi - lo) / 3
        const m2 = hi - (hi - lo) / 3
        const f1 = f(m1)
        if (f1 < 0) return refine(lo, m1)
        const f2 = f(m2)
        if (f2 < 0) return refine(m1, m2)
        if (f1 < f2) hi = m2
        else lo = m1
      }
    }
    if (t >= t1) break
    ta = tb
    da = db
    tb = t
    db = d
  }
  return -1
}

/** The camera-safe zone in GLSL, with the same numbers (uSafe is crossingState().safe). */
export const SAFE_ZONE_GLSL = /* glsl */ `
float safeZone(float r) { return 1.0 - uSafe * (1.0 - smoothstep(${SAFE_ZONE.inner.toFixed(3)}, ${SAFE_ZONE.outer.toFixed(3)}, r)); }
`

/** traceSurface in GLSL, on the shared waterHeight (needs uMaxCrest; include after waterHeight). */
export const TRACE_GLSL = /* glsl */ `
// how far the sightline point at t is on the camera's side of the surface (negative: past it)
float traceGap(vec3 ro, vec3 dir, float side, float t) {
  vec3 p = ro + dir * t;
  return side * (p.y - waterHeight(p.xz));
}
// halving between a point still on the camera's side (a) and one past the surface (b)
float traceRefine(vec3 ro, vec3 dir, float side, float a, float b) {
  for (int k = 0; k < ${TRACE.refine}; k++) {
    float m = 0.5 * (a + b);
    if (traceGap(ro, dir, side, m) < 0.0) b = m; else a = m;
  }
  return b;
}
float traceSurface(vec3 ro, vec3 dir, float side) {
  float t0 = 0.0;
  float t1 = ${TRACE.far.toFixed(3)};
  if (abs(dir.y) > 1e-6) {
    float ta = (uMaxCrest - ro.y) / dir.y;
    float tb = (-uMaxCrest - ro.y) / dir.y;
    t0 = max(min(ta, tb), 0.0);
    t1 = min(max(ta, tb), ${TRACE.far.toFixed(3)});
  } else if (abs(ro.y) > uMaxCrest) return -1.0;
  if (t0 >= t1) return -1.0;
  // skip, without evaluating any wave, the stretch where the sightline stays beyond the highest the waves can reach
  // there (a conservative bound on each step: the envelope grows with distance)
  float hz = length(dir.xz);
  for (int i = 0; i < ${TRACE.steps}; i++) {
    if (t0 >= t1) break;
    float n = min(max(t0 * ${TRACE.grow.toFixed(3)}, t0 + ${TRACE.minStep.toFixed(3)}), t1);
    float ya = side * (ro.y + dir.y * t0);
    float yb = side * (ro.y + dir.y * n);
    if (min(ya, yb) - uMaxCrest * smoothstep(${SAFE_ZONE.inner.toFixed(3)}, ${SAFE_ZONE.outer.toFixed(3)}, n * hz) <= 0.0) break;
    t0 = n;
  }
  if (t0 >= t1) return -1.0;
  float ta = t0;
  float da = traceGap(ro, dir, side, t0);
  if (da < 0.0) return t0;
  float tb = t0;
  float db = da;
  float t = t0;
  int searches = 0;
  for (int i = 0; i < ${TRACE.steps}; i++) {
    t = min(max(t * ${TRACE.grow.toFixed(3)}, t + ${TRACE.minStep.toFixed(3)}), t1);
    float d = traceGap(ro, dir, side, t);
    if (d < 0.0) return traceRefine(ro, dir, side, tb, t);
    if (db < da && db <= d && db < ${TRACE.graze.toFixed(4)} && searches < ${TRACE.searches}) {
      searches++;
      // the sightline skims the surface around tb: search the stretch for its closest point
      float lo = ta;
      float hi = t;
      for (int k = 0; k < ${TRACE.search}; k++) {
        float m1 = lo + (hi - lo) / 3.0;
        float m2 = hi - (hi - lo) / 3.0;
        float f1 = traceGap(ro, dir, side, m1);
        if (f1 < 0.0) return traceRefine(ro, dir, side, lo, m1);
        float f2 = traceGap(ro, dir, side, m2);
        if (f2 < 0.0) return traceRefine(ro, dir, side, m1, m2);
        if (f1 < f2) hi = m2; else lo = m1;
      }
    }
    if (t >= t1) break;
    ta = tb;
    da = db;
    tb = t;
    db = d;
  }
  return -1.0;
}
`
