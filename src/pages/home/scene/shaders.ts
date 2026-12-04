import { CROSS_GLSL, CROSSING, SAFE_ZONE_GLSL, TRACE_GLSL } from './crossing'
import { ENTRY, ENTRY_GLSL } from './entry'
import { OCEAN_GLSL } from './ocean'
import { SPLASH, SPLASH_GLSL } from './splash'
import { SUNLIGHT_GLSL, SUNLIGHT_UNIFORMS_GLSL } from './sunlight'

/**
 * Shaders for the homepage's dive. Everything is shaded in the same linear HDR space as the sub and tone-mapped by
 * the renderer (ACES), so the sky, its reflection, the underwater fog and the sub all match.
 */

/** Uniforms shared by every water-aware material (one object, so updating it once updates them all). */
export const ENV_UNIFORMS_GLSL = /* glsl */ `
uniform float uTime;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uHaze;
uniform vec3 uSunDir;
uniform vec3 uShallow;
uniform vec3 uDeep;
uniform float uDepthScale;
uniform float uSigma;
uniform float uCamDepth;
uniform float uSkyLight;
uniform float uDome;
uniform float uCamSide; // 1 while the camera is above the surface, 0 below
uniform float uTopW; // how much of the surface's top shows (fades out as the camera reaches the water)
uniform float uBotW; // how much of its underside shows (fades in once the camera is under)
uniform float uSafe; // 1 while the camera is at the surface: the waves close around it settle (the camera-safe zone)
uniform float uHole; // radius (m) kept clear of any surface around the lens, 0 when not needed
uniform float uPixelAngle; // one drawn pixel as an angle (rad)
uniform float uTraceOn; // 1 while the camera is near the surface: the surroundings are traced through the moving surface
uniform float uTraceFar; // how far the traced view from the camera's other side has handed over to that side's far view
uniform float uTraceAbove; // heights the two traced views are seen from (m)
uniform float uTraceBelow;
uniform vec3 uBody; // the sea's body colour seen from above
uniform vec3 uScatter;
uniform float uHazeDensity;
uniform float uMaxCrest;
uniform float uShafts; // strength of the light shafts and caustics (shallow stages only)
uniform float uCrossY; // where the soft crossing band is on the screen this frame (see crossing.ts CROSS)
uniform vec2 uScreen; // the drawing buffer's size, px
uniform float uSurfVis; // how much of the surface's own look shows: fades as the lens nears it, by the wetness
uniform float uDebugView; // review only: 0 the picture; 1–5 one term of the surface's colour; 6 which pass draws it
// the water's reaction to the sub going in (see ./entry): its footprint, how strong each part is, the ring
uniform vec4 uEntryFoot;
uniform vec2 uEntryHalf;
uniform vec4 uEntryAmp;
uniform vec4 uEntryRingAt;
uniform float uEntryRing[${ENTRY.ring.samples}];
uniform vec4 uEntryFront; // the second form's two ripple fronts: how far out (m), how high (m), each
// the entry's foam (see ./splash): 1 while its clusters show (faded as the sub backs out), unused, unused, 1 while any
// boil shows; each cluster (x, z, how far through its life 0–1, size m); each boil (x, z, when s, bubble size m)
uniform vec4 uSplash;
uniform vec4 uSplashFoam[${SPLASH.foam.clusters}];
uniform vec4 uSplashBoil[${SPLASH.boil.max}]; // where bubbles broke the surface: x, z, when (s), size (m)
${SUNLIGHT_UNIFORMS_GLSL}`

/** Noise, sky, underwater colour and the length of a sightline that runs under water. */
export const ENV_FUNCS_GLSL = /* glsl */ `
${OCEAN_GLSL}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

// value noise, smooth, 0–1
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x), mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x), u.y);
}

// pale-blue sky: soft white at the horizon, clearer blue overhead, a light haze band on the horizon itself
vec3 skyColor(vec3 d) {
  float e = d.y;
  vec3 c = mix(uHorizon, uZenith, pow(smoothstep(-0.01, 0.3, e), 0.8));
  c = mix(c, uHaze, exp(-abs(e) * 90.0) * 0.45);
  return c * uSkyLight;
}

// the water seen from inside: brighter cyan-blue near the surface, darker navy with depth, lighter looking up, with a
// slow, gentle drift of light through it
vec3 waterColor(vec3 dir, float depth) {
  vec3 base = mix(uDeep, uShallow, exp(-max(depth, 0.0) / uDepthScale));
  float up = smoothstep(-0.8, 0.9, dir.y);
  // slow, very broad swells of light: smooth sines of the view direction (no noise lattice, so no shapes or edges)
  float drift = sin(dir.x * 2.3 + dir.y * 1.1 + uTime * 0.11) * sin(dir.x * 1.3 - dir.y * 2.1 - uTime * 0.07 + 1.7);
  return base * mix(0.5, 1.25, up) * (1.0 + 0.05 * drift);
}

// light shafts from the moving surface, seen looking up and sideways; they fade with depth (uShafts)
float shafts(vec3 dir) {
  if (uShafts < 0.001) return 0.0;
  float a = dir.x / (1.15 - dir.y * 0.55); // shafts converge toward the light overhead
  float s = (0.5 + 0.5 * sin(a * 21.0 + uTime * 0.37)) * (0.5 + 0.5 * sin(a * 8.3 - uTime * 0.21 + 1.3))
          * (0.6 + 0.4 * sin(a * 3.1 + uTime * 0.13 + 4.0));
  return pow(s, 1.8) * smoothstep(-0.45, 0.35, dir.y) * uShafts;
}
// Stage 3's broad sunlight shafts (see ./sunlight), added by the passes that show the water (only while uSun > 0)
${SUNLIGHT_GLSL}

// The camera-safe zone: while the camera is at the surface, the waves within about 1.5 m of it settle toward the mean
// level (to nothing at the lens), so no crest can rise in front of the lens or pass through it (see ./crossing).
${SAFE_ZONE_GLSL}
// The sub going in disturbs the water around it (only while it does; see ./entry), and leaves foam on it (./splash).
${ENTRY_GLSL}
${SPLASH_GLSL}
// The water's height at xz, the one used everywhere: the visible surface, the sub's wetting and its tint.
float waterHeight(vec2 xz) { return oceanHeight(xz, uTime) * safeZone(length(xz)) + entryHeight(xz); }

// The lens crossing the surface (see crossing.ts CROSS): how much of the view in the water shows at a fragment; every
// part of the picture (the surroundings, the water, the sub's water treatment) and the optics pass use this one mask
${CROSS_GLSL}
// half a display step of noise, so the slow dark gradients never band
vec3 dither(vec2 frag) { return vec3((hash12(frag) - 0.5) / 255.0); }

// how much of the segment a → b runs below a flat surface at height level
float waterPath(vec3 a, vec3 b, float level) {
  float L = distance(a, b);
  float da = level - a.y;
  float db = level - b.y;
  if (da <= 0.0 && db <= 0.0) return 0.0;
  if (da >= 0.0 && db >= 0.0) return L;
  if (db > 0.0) {
    // from the air the sightline bends down at the surface (Snell), so under water it runs steeper and much shorter
    // than the straight line would: the depth over the cosine of the refracted angle
    float cosI = abs(b.y - a.y) / max(L, 1e-5);
    float sinT = sqrt(max(1.0 - cosI * cosI, 0.0)) / 1.333;
    return db / sqrt(1.0 - sinT * sinT);
  }
  return L * da / abs(da - db);
}

// the underwater picture in a direction, from a given depth: the water's colour plus the shafts
vec3 underwaterView(vec3 dir, float depth) {
  return waterColor(dir, depth) * (1.0 + 0.55 * shafts(dir));
}

// fine ripples: slopes of three octaves of drifting value noise (no directional sines, so no stripes), each faded out
// once it is smaller than a few pixels (pw: the pixel's size on the water); what is faded becomes roughness
vec3 ripples(vec2 p, float t, float pw) {
  vec2 s = vec2(0.0);
  float kept = 0.0;
  float scale = 1.3;
  float amp = 0.1;
  vec2 drift = vec2(0.21, -0.34);
  for (int i = 0; i < 3; i++) {
    float aa = 1.0 - smoothstep(0.08, 0.25, pw * scale);
    vec2 q = p * scale + drift * t * (1.0 + float(i) * 0.6);
    float e = 0.08;
    float n0 = vnoise(q);
    s += vec2(vnoise(q + vec2(e, 0.0)) - n0, vnoise(q + vec2(0.0, e)) - n0) / e * amp * aa;
    kept += aa;
    scale *= 2.7;
    amp *= 0.62;
    drift = vec2(-drift.y, drift.x) * 1.3;
  }
  return vec3(s, kept / 3.0);
}

// The surface seen from above (normal N, V toward the camera, dist away): rough Fresnel mix of the water body and what
// it reflects (refl), a soft sun glint, and aerial haze toward the horizon that hides the far edge.
float surfaceFresnel(vec3 N, vec3 V, float rough) {
  float NdV = max(dot(N, V), 0.0);
  float Fmax = max(1.0 - rough * 0.55, 0.02); // rough water never turns into a mirror at grazing angles
  return 0.02 + (Fmax - 0.02) * pow(1.0 - NdV, 5.0);
}
vec3 skyReflection(vec3 N, vec3 V, float rough) {
  vec3 R = reflect(-V, N);
  R.y = abs(R.y);
  return mix(skyColor(R), skyColor(normalize(vec3(R.x, R.y + 0.22, R.z))), rough);
}
// review only (uDebugView 1–5): one term of the surface's colour, coded as red = its brightness (green 0 marks it)
float debugLum(vec3 c) { float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); return l / (1.0 + l); }
vec3 surfaceAbove(vec3 N, vec3 V, float dist, float crest, float rough, vec3 refl, float F) {
  float lift = clamp(0.5 + crest * 14.0, 0.0, 1.0);
  vec3 body = uBody + uScatter * lift * (0.35 + 0.65 * max(dot(N, uSunDir), 0.0));
  vec3 c = mix(body * uSkyLight, refl, F);
  vec3 H = normalize(uSunDir + V);
  c += uHaze * uSkyLight * min(pow(max(dot(N, H), 0.0), mix(300.0, 40.0, rough)) * 0.35, 0.25);
  float haze = 1.0 - exp(-dist * uHazeDensity);
  // (seen only on the air side of the lens crossing, crossWet: on the water side the pixel shows the view in the water)
  vec3 seen = mix(c, skyColor(normalize(vec3(-V.x, 0.02, -V.z))) * 0.93, haze);
  if (uDebugView > 0.5 && uDebugView < 5.5) {
    if (uDebugView < 1.5) return vec3(F, 0.0, 0.0); // the Fresnel weight of the reflection
    if (uDebugView < 2.5) return vec3(debugLum(refl * F * (1.0 - haze)), 0.0, 0.0); // the reflection
    if (uDebugView < 3.5) return vec3(debugLum(body * uSkyLight * (1.0 - F) * (1.0 - haze)), 0.0, 0.0); // the water body
    if (uDebugView < 4.5) return vec3(haze, 0.0, 0.0); // the aerial haze toward the horizon
    return vec3(debugLum(seen), 0.0, 0.0); // the surface's whole colour
  }
  return seen;
}

// The surface seen from below: inside Snell's window the sky shows through; outside it, the surface mirrors the water
// around it (total internal reflection), shimmering with the ripples; at a grazing angle it matches the water behind
// it, so it never reads as a wall.
vec3 surfaceBelow(vec3 N, vec3 V, float dist) {
  vec3 Nd = -N;
  vec3 I = -V;
  vec3 T = refract(I, Nd, 1.333);
  float shimmer = clamp(0.5 + 4.0 * (N.x * 0.8 + N.z * 0.6), 0.0, 1.0);
  vec3 inside = underwaterView(normalize(vec3(I.x, 0.25, I.z)), max(uCamDepth, 0.0)) * mix(0.92, 1.3, shimmer);
  float Fr = 1.0;
  vec3 through = vec3(0.0);
  if (dot(T, T) > 1e-4) {
    float cosT = max(dot(T, -Nd), 0.0);
    Fr = 0.02 + 0.98 * pow(1.0 - cosT, 5.0);
    through = skyColor(T) * 1.05;
  }
  vec3 c = mix(through, inside, Fr);
  // as the lens nears the surface from below, the underside gives way to the water around it too
  return mix(underwaterView(-V, max(uCamDepth, 0.0)), c, exp(-uSigma * max(dist - uDome, 0.0)) * uSurfVis);
}

${TRACE_GLSL}

// What a sightline from height y over the camera (side 1: in the air, −1: in the water) sees, traced through the real,
// moving surface and shaded exactly as the water mesh shades it: from the air, the sky, or the surface where the
// sightline meets it; from the water, the water, or the underside where it meets it, which shows the sky only where
// the light really gets through (Snell's window) and elsewhere mirrors the water (total internal reflection).
vec3 tracedView(vec3 dir, float y, float side) {
  vec3 ro = vec3(cameraPosition.x, y, cameraPosition.z);
  float t = traceSurface(ro, dir, side);
  if (t < 0.0) return side > 0.0 ? skyColor(dir) : underwaterView(dir, max(uCamDepth, 0.0));
  vec3 P = ro + dir * t;
  // the normal of the wave point that sits at P (its rest position, as the mesh's vertices use)
  vec2 rest = P.xz;
  rest = P.xz - oceanOffset(rest, uTime).xz;
  rest = P.xz - oceanOffset(rest, uTime).xz;
  vec3 n = normalize(mix(vec3(0.0, 1.0, 0.0), oceanNormal(rest, uTime), safeZone(length(rest))));
  vec2 es = entrySlope(P.xz);
  n = normalize(vec3(n.x - es.x * n.y, n.y, n.z - es.y * n.y));
  vec3 rip = ripples(P.xz, uTime, t * uPixelAngle / max(abs(dir.y), 0.02));
  float rough = clamp(0.2 + 0.6 * (1.0 - rip.z), 0.0, 1.0);
  vec3 N = normalize(vec3(n.x - rip.x * 0.3, n.y, n.z - rip.y * 0.3));
  vec3 V = -dir;
  float foam = splashFoam(P.xz, t * uPixelAngle / max(abs(dir.y), 0.02));
  if (side > 0.0) return mix(surfaceAbove(N, V, t, P.y, rough, skyReflection(N, V, rough), surfaceFresnel(N, V, rough)), splashFoamAbove(N), foam);
  return mix(surfaceBelow(N, V, t), splashFoamBelow(), foam * 0.75);
}

// What the camera sees where the water mesh does not cover, as the view in the air (wetSide false) or the view in the
// water (true); the passes put the two together by the lens crossing (crossWet). Away from the
// surface, the far views: in the air the sky (and, from below, looking down, the open surface as seen from just above
// it), in the water the water. Near it, the views traced from just above and just below the surface (where the mesh is
// not drawn at all, they are the whole picture); toward the edges of that stretch the other side's traced view hands
// over to its far view.
vec3 farDry(vec3 dir) {
  if (uCamSide > 0.5 || dir.y >= 0.0) return skyColor(dir);
  vec3 N = vec3(0.0, 1.0, 0.0);
  vec3 V = -dir;
  return surfaceAbove(N, V, min(${CROSSING.lift.toFixed(3)} / max(-dir.y, 1e-4), 400.0), 0.0, 0.5, skyReflection(N, V, 0.5), surfaceFresnel(N, V, 0.5));
}
vec3 surroundingsSide(vec3 dir, bool wetSide) {
  if (uTraceOn < 0.5) return wetSide ? underwaterView(dir, max(uCamDepth, 0.0)) : farDry(dir);
  if (uDebugView > 5.5) return vec3(0.0, 1.0, 0.0);
  if (uDebugView > 0.5) return tracedView(dir, uCamSide > 0.5 ? uTraceAbove : uTraceBelow, uCamSide > 0.5 ? 1.0 : -1.0);
  // wherever the water mesh is drawn it covers every sightline that meets the surface (the backdrop never shows there);
  // from below, the mesh's underside takes its view in the air from here, so both are the same traced view
  if (uCamSide > 0.5 && uTopW > 0.0 && dir.y < -0.001) return vec3(0.0);
  if (uCamSide < 0.5 && uBotW > 0.0 && dir.y > 0.001) {
    if (wetSide) return vec3(0.0);
    vec3 dry = uTraceFar < 0.999 ? tracedView(dir, uTraceAbove, 1.0) : vec3(0.0);
    return uTraceFar > 0.0 ? mix(dry, farDry(dir), uTraceFar) : dry;
  }
  if (!wetSide) {
    float far = uCamSide < 0.5 ? uTraceFar : 0.0;
    vec3 dry = far < 0.999 ? tracedView(dir, uTraceAbove, 1.0) : vec3(0.0);
    return far > 0.0 ? mix(dry, farDry(dir), far) : dry;
  }
  float far = uCamSide > 0.5 ? uTraceFar : 0.0;
  vec3 under = far < 0.999 ? tracedView(dir, uTraceBelow, -1.0) : vec3(0.0);
  return far > 0.0 ? mix(under, underwaterView(dir, max(uCamDepth, 0.0)), far) : under;
}
`

/**
 * The surroundings traced through the moving surface (only while the camera is near it), drawn at a reduced resolution
 * one side of the lens's waterline at a time (uTraceWetSide 0: the view in the air, 1: in the water), each into its own
 * texture the backdrop and the water sample: linear colour, before tone mapping.
 */
export const TRACE_VIEW_SHADER = {
  vertexShader: /* glsl */ `
    varying vec2 vNdc;
    void main() { vNdc = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
  fragmentShader: /* glsl */ `
    ${ENV_UNIFORMS_GLSL}
    uniform mat4 uProjInv;
    uniform mat4 uCamWorld;
    uniform float uTraceWetSide;
    varying vec2 vNdc;
    ${ENV_FUNCS_GLSL}
    void main() {
      vec4 v = uProjInv * vec4(vNdc, -1.0, 1.0);
      vec3 dir = normalize((uCamWorld * vec4(v.xyz / v.w, 1.0)).xyz - cameraPosition);
      gl_FragColor = vec4(surroundingsSide(dir, uTraceWetSide > 0.5), 1.0);
    }`,
}

/**
 * The optics of the lens crossing, on the finished picture (copied into uFrame): inside the soft crossing band only, the
 * film of water on the lens bends the picture a little, softens it and lets its brightness ripple; strongest in the
 * middle of the band, nothing at its edges, and nothing at all outside it (those pixels are left exactly as drawn).
 */
export const CROSS_OPTICS = { refract: 0.006, blur: 0.008, shimmer: 0.04 }
export const CROSS_OPTICS_SHADER = {
  vertexShader: /* glsl */ `
    void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D uFrame;
    uniform float uCrossY;
    uniform vec2 uScreen;
    uniform float uTime;
    ${CROSS_GLSL}
    // smooth value noise for the film's irregular bending (no regular ripples)
    float filmHash(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }
    float filmNoise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(mix(filmHash(i), filmHash(i + vec2(1.0, 0.0)), u.x), mix(filmHash(i + vec2(0.0, 1.0)), filmHash(i + vec2(1.0, 1.0)), u.x), u.y);
    }
    void main() {
      float m = crossWet(gl_FragCoord.xy);
      float b = 4.0 * m * (1.0 - m);
      if (b < 0.08) discard;
      vec2 uv = gl_FragCoord.xy / uScreen;
      float asp = uScreen.x / uScreen.y;
      vec2 q = vec2(uv.x * asp, uv.y);
      vec2 n = vec2(filmNoise(q * 7.0 + vec2(uTime * 0.5, -uTime * 0.7)), filmNoise(q * 7.0 + vec2(17.3 - uTime * 0.6, 5.1 + uTime * 0.4))) - 0.5;
      vec2 at = uv + n * 2.0 * b * ${CROSS_OPTICS.refract.toFixed(4)} * vec2(1.0 / asp, 1.0);
      vec2 r = b * ${CROSS_OPTICS.blur.toFixed(4)} * vec2(0.7071 / asp, 0.7071);
      vec3 c = texture2D(uFrame, at).rgb * 0.2
        + (texture2D(uFrame, at + r).rgb + texture2D(uFrame, at - r).rgb
        + texture2D(uFrame, at + vec2(r.x, -r.y)).rgb + texture2D(uFrame, at + vec2(-r.x, r.y)).rgb) * 0.2;
      c *= 1.0 + b * ${CROSS_OPTICS.shimmer.toFixed(3)} * 2.0 * n.x;
      gl_FragColor = vec4(c, 1.0);
    }`,
}

/** Full-screen sky / underwater backdrop, drawn last (depth-tested) where nothing else covers the screen. */
export const BACKDROP_SHADER = {
  vertexShader: /* glsl */ `
    varying vec2 vNdc;
    void main() { vNdc = position.xy; gl_Position = vec4(position.xy, 0.999999, 1.0); }`,
  fragmentShader: /* glsl */ `
    ${ENV_UNIFORMS_GLSL}
    uniform mat4 uProjInv;
    uniform mat4 uCamWorld;
    uniform sampler2D uTracedDry; // the traced surroundings (TRACE_VIEW_SHADER), while uTraceOn: the view in the air
    uniform sampler2D uTracedWet; // and the view in the water
    uniform vec2 uDrawSize; // drawing buffer size, px
    varying vec2 vNdc;
    ${ENV_FUNCS_GLSL}
    void main() {
      vec4 v = uProjInv * vec4(vNdc, -1.0, 1.0);
      vec3 nearW = (uCamWorld * vec4(v.xyz / v.w, 1.0)).xyz;
      vec3 dir = normalize(nearW - cameraPosition);
      // the view in the air and the view in the water, put together by the lens crossing (crossWet)
      float w = crossWet(gl_FragCoord.xy);
      vec2 uv = gl_FragCoord.xy / uDrawSize;
      vec3 dry = vec3(0.0);
      vec3 wetc = vec3(0.0);
      if (w < 0.999) dry = uTraceOn > 0.5 ? texture2D(uTracedDry, uv).rgb : surroundingsSide(dir, false);
      if (w > 0.001) wetc = uTraceOn > 0.5 ? texture2D(uTracedWet, uv).rgb : surroundingsSide(dir, true);
      vec3 c = mix(dry, wetc, w);
      // Stage 3's sunlight (see ./sunlight): the water between the lens and what it sees, lit by the shafts
      if (uSun > 0.0) c += sunlight(c, dir) * w;
      if (uDebugView > 0.5 && uTraceOn > 0.5) c = uCamSide > 0.5 ? texture2D(uTracedDry, uv).rgb : texture2D(uTracedWet, uv).rgb;
      gl_FragColor = vec4(c, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      gl_FragColor.rgb += dither(gl_FragCoord.xy);
      if (uDebugView > 5.5) gl_FragColor.rgb = uTraceOn > 0.5 ? c : vec3(0.0, 0.0, 1.0);
      else if (uDebugView > 0.5 && uTraceOn > 0.5 && c.g == 0.0) gl_FragColor.rgb = c;
    }`,
}

/** The ocean surface: Gerstner displacement, noise ripples, rough Fresnel sky + faint sub reflection, and its underside. */
export const WATER_SHADER = {
  vertexShader: /* glsl */ `
    ${ENV_UNIFORMS_GLSL}
    ${OCEAN_GLSL}
    ${SAFE_ZONE_GLSL}
    ${ENTRY_GLSL}
    varying vec3 vWorld;
    varying vec3 vNormalW;
    varying float vCrest;
    void main() {
      vec2 p = position.xz;
      float safe = safeZone(length(p));
      vec3 o = oceanOffset(p, uTime) * safe;
      vWorld = vec3(p.x + o.x, o.y, p.y + o.z);
      // the broad rim the sub pushes up as it goes in (its finer ripples are in the shading: the mesh is too coarse)
      vWorld.y += entryPush(vWorld.xz) * oceanFade(${(4 * ENTRY.push.width).toFixed(3)}, length(p));
      vNormalW = normalize(mix(vec3(0.0, 1.0, 0.0), oceanNormal(p, uTime), safe));
      vCrest = o.y;
      gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    ${ENV_UNIFORMS_GLSL}
    uniform sampler2D uReflection;
    uniform float uReflectOn;
    uniform float uReflectGain;
    uniform vec2 uResolution;
    uniform sampler2D uTracedDry; // the traced view in the air (TRACE_VIEW_SHADER), while uTraceOn
    uniform vec2 uDrawSize;
    varying vec3 vWorld;
    varying vec3 vNormalW;
    varying float vCrest;
    ${ENV_FUNCS_GLSL}

    void main() {
      vec3 V = cameraPosition - vWorld;
      float dist = length(V);
      V /= dist;
      vec2 fw = fwidth(vWorld.xz);
      float pw = max(fw.x, fw.y);
      vec3 rip = ripples(vWorld.xz, uTime, pw);
      float rough = clamp(0.2 + 0.6 * (1.0 - rip.z), 0.0, 1.0); // moderate, rougher where detail is lost
      vec3 N = normalize(vec3(vNormalW.x - rip.x * 0.3, vNormalW.y, vNormalW.z - rip.y * 0.3));
      // the sub going in: its rim, lapping and ring tilt the surface around it (faded where a pixel covers a ripple)
      vec2 es = entrySlope(vWorld.xz) * (1.0 - smoothstep(0.03, 0.08, pw));
      N = normalize(vec3(N.x - es.x * N.y, N.y, N.z - es.y * N.y));
      // the surface never reaches the lens: while the camera is at it, a small clear zone stays around the lens
      if (uHole > 0.0 && length(vWorld.xz) < uHole) discard;
      // which side the camera sees it from follows the camera's own side of the water (steady while paused); by the
      // lens crossing (crossWet) the pixel shows what the same sightline shows in the water instead (from just under
      // the surface, looking down: the water) or in the air (from just above it, looking up: the sky). It is opaque
      // plain geometry, depth-tested, and never drawn over the sub (stencil): the sub shades its own submerged part
      float wet = crossWet(gl_FragCoord.xy);
      vec3 above = vec3(0.0);
      vec3 below = vec3(0.0);
      if (uCamSide > 0.5 && uTopW > 0.0) {
        float F = surfaceFresnel(N, V, rough);
        vec3 refl = skyReflection(N, V, rough);
        if (uReflectOn > 0.5) {
          // strongly broken up by the waves, and blurred
          vec2 uv = gl_FragCoord.xy / uResolution + N.xz * vec2(0.18, 0.4) / (1.0 + dist * 0.08);
          vec2 px = (4.0 + 6.0 * rough) / uResolution;
          vec4 r = texture2D(uReflection, uv) * 0.4
            + (texture2D(uReflection, uv + vec2(px.x, 0.0)) + texture2D(uReflection, uv - vec2(px.x, 0.0))
            + texture2D(uReflection, uv + vec2(0.0, px.y)) + texture2D(uReflection, uv - vec2(0.0, px.y))) * 0.15;
          refl = mix(refl, r.rgb, r.a * uReflectGain); // faint; r.a already fades with height above the water
        }
        above = surfaceAbove(N, V, dist, vCrest, rough, refl, F);
      }
      if (uCamSide < 0.5 && uBotW > 0.0) below = surfaceBelow(N, V, dist);
      // the entry's foam, on either side of the surface (see ./splash)
      float foam = splashFoam(vWorld.xz, pw);
      above = mix(above, splashFoamAbove(N), foam);
      below = mix(below, splashFoamBelow(), foam * 0.75);
      vec3 c = uCamSide > 0.5 ? above : below;
      vec3 raw = c;
      if (uCamSide > 0.5 && wet > 0.001) c = mix(c, underwaterView(-V, max(uCamDepth, 0.0)), wet);
      // (from below, the far troughs dip under the lens's height: looking down at them, the view from just above the
      // surface is that surface, not the sky, as in the traced view and the backdrop)
      if (uCamSide < 0.5 && wet < 0.999) {
        vec3 dry = uTraceOn > 0.5 ? texture2D(uTracedDry, gl_FragCoord.xy / uDrawSize).rgb : farDry(-V);
        c = mix(dry, c, wet);
      }
      // Stage 3's sunlight (see ./sunlight): the water between the lens and the surface above, lit by the shafts
      if (uSun > 0.0 && uCamSide < 0.5) c += sunlight(c, -V) * wet;
      gl_FragColor = vec4(c, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      gl_FragColor.rgb += dither(gl_FragCoord.xy);
      if (uDebugView > 5.5) gl_FragColor.rgb = vec3(1.0, 0.0, 0.0);
      else if (uDebugView > 0.5 && uCamSide > 0.5) gl_FragColor.rgb = raw;
    }`,
}

/**
 * Patches a sub material (MeshStandard/Physical) so it knows about the water. Seen from above, its submerged part is
 * refracted (raised and wobbling with the surface); under the local surface its light is absorbed (red first), near
 * the surface faint caustics play on its upper faces, and a sightline through water fades toward the water's colour.
 */
/** The most the sky's glint on the surface may cover a submerged part of the sub (never a veil). */
export const SUB_GLINT_MAX = 0.05

export const SUB_PATCH = {
  vertexDecl: /* glsl */ `
    varying vec3 vWaterWorld;
    ${ENV_UNIFORMS_GLSL}
    ${OCEAN_GLSL}
  `,
  vertexMain: /* glsl */ `
    vWaterWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
  `,
  fragmentDecl: /* glsl */ `
    varying vec3 vWaterWorld;
    uniform vec3 uAbsorb;
    uniform float uAbsorbMax;
    uniform float uBodyDepth;
    uniform float uEntryFoam; // how much foam may form where the hull meets the water (only while the sub goes in)
    const float SUB_GLINT_MAX = ${SUB_GLINT_MAX.toFixed(3)};
    ${ENV_UNIFORMS_GLSL}
    ${ENV_FUNCS_GLSL}
  `,
  fragmentMain: /* glsl */ `
    {
      // the camera's side of the water for this fragment: the lens crossing (crossWet) passes over the sub as over the
      // rest of the picture, so the part of it on the water side is seen through the water and the rest through air
      float camAir = 1.0 - crossWet(gl_FragCoord.xy);
      // far from the surface the local wave height makes no visible difference: skip evaluating it
      float surfW = abs(vWaterWorld.y) < uMaxCrest + 0.03 ? waterHeight(vWaterWorld.xz) : 0.0;
      float under = surfW - vWaterWorld.y;
      vec3 absorb = exp(-uAbsorb * clamp(under, 0.0, uAbsorbMax));
      float wet = smoothstep(-0.004, 0.03, under);
      gl_FragColor.rgb *= mix(vec3(1.0), absorb, wet);
      // seen from above, the water between the surface and the part takes on the body colour of the water around it
      gl_FragColor.rgb = mix(gl_FragColor.rgb, uBody, (1.0 - exp(-uBodyDepth * max(under, 0.0))) * wet * camAir);
      if (uShafts > 0.001 && under > 0.0) {
        vec3 nW = inverseTransformDirection(normal, viewMatrix);
        vec2 cp = vWaterWorld.xz * 2.2;
        float c = pow(1.0 - abs(2.0 * vnoise(cp + uTime * 0.35) - 1.0), 7.0)
                + pow(1.0 - abs(2.0 * vnoise(cp * 1.4 - uTime * 0.27 + 5.0) - 1.0), 7.0);
        gl_FragColor.rgb *= 1.0 + 0.55 * c * uShafts * max(nW.y, 0.0) * exp(-under / 3.0);
      }
      // the sightline from the camera itself, through water on the water side of the lens crossing and through air on
      // its air side (the crossing follows the camera's height over the surface over the lens, so a paused camera
      // never makes the sub pulse as the waves pass it)
      vec3 vd = normalize(vWaterWorld - cameraPosition);
      vec3 camAbove = vec3(cameraPosition.x, max(cameraPosition.y, surfW + 0.001), cameraPosition.z);
      vec3 camBelow = vec3(cameraPosition.x, min(cameraPosition.y, surfW - 0.001), cameraPosition.z);
      float Lw = mix(waterPath(camBelow, vWaterWorld, surfW), waterPath(camAbove, vWaterWorld, surfW), camAir);
      gl_FragColor.rgb = mix(waterColor(vd, max(uCamDepth, 0.0)), gl_FragColor.rgb, exp(-uSigma * Lw));
      // seen from above, the surface in front of a submerged part (all per fragment, nothing is drawn over the sub):
      // the part shimmers a little with the waves (the light let through varies with their slope) and the surface
      // gives back a faint glint of the sky, capped so it never becomes a veil
      float fwU = fwidth(under);
      if (camAir > 0.001 && wet > 0.0) {
        // the slope of the two longest swells over the part (the shorter waves barely tilt the surface at this scale)
        vec2 slope = vec2(0.0);
        for (int i = 0; i < 2; i++) {
          vec4 A = OCEAN_A[i];
          vec4 B = OCEAN_B[i];
          slope += A.xy * (A.z * A.w * cos(A.z * dot(A.xy, vWaterWorld.xz) - B.x * uTime + B.z));
        }
        slope += entrySlope(vWaterWorld.xz) * 0.5; // and with the water the sub pushes and the ring it sends out
        float k = wet * camAir;
        gl_FragColor.rgb *= 1.0 + 1.5 * k * dot(slope, vec2(0.8, 0.6));
        float F = 0.02 + 0.98 * pow(1.0 - clamp(-vd.y, 0.0, 1.0), 5.0);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, skyColor(vec3(vd.x, abs(vd.y), vd.z)), min(F, SUB_GLINT_MAX) * k);
        // the entry's foam on the surface in front of the part (the water itself is never drawn over the sub)
        if ((uSplash.x > 0.0 || uSplash.w > 0.0) && vd.y < -1e-4) {
          float ts = (surfW - cameraPosition.y) / vd.y;
          vec2 ps = cameraPosition.xz + vd.xz * ts;
          float foam = splashFoam(ps, ts * uPixelAngle / max(-vd.y, 0.02));
          // (from the Hero's low camera most of the foam lies on the surface in front of the hull: it is drawn here)
          gl_FragColor.rgb = mix(gl_FragColor.rgb, splashFoamAbove(vec3(0.0, 1.0, 0.0)), 0.45 * foam * k);
        }
      }
      // where the surface meets the hull: a thin light line, about two pixels wide at any distance
      if (abs(vWaterWorld.y) < uMaxCrest + 0.02) {
        float x = under / max(fwU * 1.2, 1e-5);
        gl_FragColor.rgb += uHaze * 0.22 * exp(-x * x) * (1.0 - uEntryFoam);
      }
      // while the sub goes through the surface: a thin, irregular edge of foam clinging to the hull just above the
      // (moving, displaced) waterline, its height varying slowly along the hull (1–7 mm, never a row of dots), and a
      // little aerated water just under it
      if (uEntryFoam > 0.0 && under > -0.012 && under < 0.015) {
        float n1 = vnoise(vWaterWorld.xz * 7.0 + vec2(uTime * 0.21, -uTime * 0.17));
        float n2 = vnoise(vWaterWorld.xz * 23.0 - vec2(uTime * 0.37, uTime * 0.29));
        float thick = 0.0015 + 0.0085 * smoothstep(0.2, 0.9, n1) * (0.65 + 0.7 * n2);
        float aa = max(fwU, 2e-4);
        float edge = smoothstep(-aa, aa, 0.0008 - under) * (1.0 - smoothstep(thick - aa, thick + aa, -under));
        float aerated = step(0.0, under) * (1.0 - smoothstep(0.0, 0.008, under)) * (0.04 + 0.06 * n1);
        // only on the hull's steep faces, where the water meets it along a line (a face lying at the surface would
        // otherwise turn into a pale sheet)
        float steep = 1.0 - smoothstep(0.55, 0.85, abs(inverseTransformDirection(normal, viewMatrix).y));
        gl_FragColor.rgb = mix(gl_FragColor.rgb, uHaze * (0.6 + 0.2 * n2), uEntryFoam * steep * (0.55 * edge + aerated));
      }
    }
  `,
}

/**
 * Stage 4 headlights as soft volumes: each lamp's light is gathered along every sightline through its (wide, soft)
 * cone, falling off with distance and fading through the water. No geometry, so no polygon edges or hard ends.
 * Drawn after the backdrop without a depth test (the far water surface never clips them); the stencil keeps them off
 * the sub.
 */
export const BEAM_VOLUME_SHADER = {
  vertexShader: /* glsl */ `
    varying vec2 vNdc;
    void main() { vNdc = position.xy; gl_Position = vec4(position.xy, 0.999999, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform mat4 uProjInv;
    uniform mat4 uCamWorld;
    uniform vec3 uLampPos[2];
    uniform vec3 uLampDir[2];
    uniform float uLength;
    uniform vec2 uSpread; // angular spread of each beam, rad
    uniform vec2 uGain; // each beam's share of the light
    uniform vec2 uNear; // the extra light close to the lamps: how much, over how far (m)
    uniform float uFar; // the extra fade with distance (1/m²)
    uniform vec2 uWash; // a broad soft wash around each beam: its share, and its width against the beam's own
    uniform vec2 uFront; // how far out each beam's front has travelled (m) as they come on
    uniform float uIntensity;
    uniform float uSigma;
    uniform vec3 uColor;
    varying vec2 vNdc;
    void main() {
      vec4 v = uProjInv * vec4(vNdc, -1.0, 1.0);
      vec3 ro = cameraPosition;
      vec3 rd = normalize((uCamWorld * vec4(v.xyz / v.w, 1.0)).xyz - ro);
      float acc = 0.0;
      for (int l = 0; l < 2; l++) {
        vec3 P = uLampPos[l];
        vec3 D = uLampDir[l];
        // each beam is a soft Gaussian tube around its axis that widens with distance: integrate it along the
        // sightline analytically at the point where the sightline passes closest to the axis (no sampling, no grain)
        vec3 w0 = ro - P;
        float b = dot(rd, D);
        float den = max(1.0 - b * b, 1e-4);
        float along = clamp((dot(D, w0) - b * dot(rd, w0)) / den, 0.0, uLength);
        vec3 X = P + D * along;
        float t = max(dot(X - ro, rd), 0.0);
        float r = distance(ro + rd * t, X);
        float sigma = max(along * (l == 0 ? uSpread.x : uSpread.y), 0.015);
        float path = min(sigma * 2.5066 / sqrt(den), uLength);
        float fall = exp(-uSigma * 1.5 * along) / (1.0 + along * along * 0.3)
                   * smoothstep(0.0, 0.12, along) * (1.0 - smoothstep(uLength * 0.45, uLength, along));
        // brightest by the lamps, fading on toward the copy and beyond (a beam widens and thins with distance)
        float near = 1.0 + uNear.x * exp(-along / uNear.y);
        float far = 1.0 / (1.0 + uFar * along * along);
        // its core, and round it a broad soft wash (the haze the beam lights), both only as far as its front has come
        float fr = l == 0 ? uFront.x : uFront.y;
        float reached = 1.0 - smoothstep(fr * 0.6, fr, along);
        float ws = sigma * uWash.y;
        float wash = uWash.x * exp(-0.5 * r * r / (ws * ws)) * min(ws * 2.5066 / sqrt(den), uLength) / (0.35 + ws * 2.0);
        float core = exp(-0.5 * r * r / (sigma * sigma)) * path / (0.35 + sigma * 2.0);
        acc += (l == 0 ? uGain.x : uGain.y) * near * far * reached * (core + wash) * fall * exp(-uSigma * t);
      }
      gl_FragColor = vec4(uColor * acc * uIntensity, 1.0);
      #include <colorspace_fragment>
    }`,
}
