import {
  AdditiveBlending, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry, ShaderMaterial, Vector2, Vector3, type IUniform,
} from 'three'
import { lampLevels } from './dive'

/**
 * Stage 4's marine snow: organic specks drifting in the deep water, drawn as one instanced batch of soft camera-facing
 * quads, in two populations. A dense field of tiny specks lies along each beam's rest path, from its lamp through
 * its part of the copy and a little past it (the scene sets those paths for the viewport), as many per metre near the
 * lamps as at the copy: in the dark they are all but invisible, and they light up all along the beams, so the light
 * visibly carries from the lamps to the words. They wander a little where they are, so they stay in the water the
 * beams cross (the cursor steers the beams through them, never drags them along). A sparse background fills the view at every depth, mostly tiny too,
 * with a few larger, faintly visible pieces (out of focus near the lens). They are lit by the beams' own uniforms, so
 * they follow the cursor-steered beams exactly, drift on the scene clock alone, and come and go with the headlights.
 */
export const SNOW = {
  count: 1600,
  /** how many of them are the dense field the beams light (the rest are the background) */
  field: 1000,
  /** of the field, the share along the upper beam (the rest along the lower) */
  upperShare: 0.58,
  /**
   * Around the copy the flakes give way to the beams' haze: along each beam, from `from` to `to` of the way to the
   * copy, a flake's light eases down by up to `depth` and its point softens (drawn wider and flatter, never smaller
   * than `softPx` CSS px), so they pass around and between the words without sparkling over them. It follows the
   * light (a function of the distance along each beam, not of a box on the screen).
   */
  nearCopy: { from: 0.5, to: 1.0, depth: 0.6, softPx: 2.2, cap: 0.4 },
  /** the field's flakes bunch toward the lamps: how far along each is goes as u^`bunch` (1: even per metre) */
  bunch: 1.3,
  /**
   * The field along a beam's rest path: from `start` of its length (m, from the lamp), out to a radius that grows
   * `slope` m per m and starts at `r0` m; each flake wanders within `wander` m (wrapping round, faded near the ends).
   */
  path: { start: 0.06, slope: 0.16, r0: 0.03, wander: 0.35 },
  /** The background's volume (m, world), wrapping round in x and y: the wider view. */
  box: { min: [-4.5, -16.8, -12], max: [4.5, -11.2, -0.8] },
  /** how close (m) to the box's sides a flake fades out, after a margin where it is not drawn at all (it wraps there) */
  edge: { margin: 0.15, fade: 0.6 },
  fieldEdge: { margin: 0.03, fade: 0.12 },
  /** radius (m): most are tiny specks, some a little larger, a very few larger still */
  size: { tiny: [0.0012, 0.0035], small: [0.004, 0.006], larger: [0.006, 0.009], shares: [0.82, 0.13] },
  /** settling (m/s), a slow current across the view (m/s), and a gentle sway (m, s) */
  drift: { fall: [0.004, 0.012], current: 0.003, sway: [0.015, 0.04], period: [7, 14] },
  /** out of focus toward the lens: the blur's size (thin lens, focused on the sub), never more than maxPx (CSS px) */
  blur: { aperture: 0.003, focus: 3.2, maxPx: 9, minPx: 1.1 },
  /**
   * In the dark water only the background shows, by its size (cubed: the tiny ones vanish, the few larger pieces stay
   * faint), at most `ambient`; the field shows only where a beam lights it. In a beam, `gain`.
   */
  ambient: 0.12,
  ambientSize: 0.008,
  gain: 5,
} as const

/** How much of the snow shows at a visual progress: exactly the Stage 4 headlights' lens level (see lampLevels). */
export function snowLevel(vp: number) {
  return lampLevels(vp).lens
}

/** small, fast, seeded random (mulberry32) */
function random(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export interface Flakes {
  count: number
  /** 1 for the field along the upper beam, 2 along the lower, 0 for the background */
  field: Uint8Array
  /** where each starts: world m (x, y, z) for the background; for the field, how far along its path (0–1) and where
   *  across it (a point in the unit disc) */
  pos: Float32Array
  /** radius (m) */
  size: Float32Array
  /** fall (m/s), sway amplitude (m), sway rate (rad/s), phase (rad) */
  move: Float32Array
}

/** The flakes: the same every time. */
export function seedSnow(seed = 7): Flakes {
  const r = random(seed)
  const n = SNOW.count
  const pos = new Float32Array(n * 3)
  const field = new Uint8Array(n)
  const size = new Float32Array(n)
  const move = new Float32Array(n * 4)
  const lerp = ([a, b]: readonly number[], u: number) => a + (b - a) * u
  for (let i = 0; i < n; i++) {
    field[i] = i < SNOW.field * SNOW.upperShare ? 1 : i < SNOW.field ? 2 : 0
    if (field[i]) {
      const u = r() ** SNOW.bunch
      const rad = Math.sqrt(r())
      const ang = 2 * Math.PI * r()
      pos.set([u, rad * Math.cos(ang), rad * Math.sin(ang)], i * 3)
    } else for (let k = 0; k < 3; k++) pos[i * 3 + k] = lerp([SNOW.box.min[k], SNOW.box.max[k]], r())
    const kind = r()
    const S = SNOW.size
    // the field is all tiny specks; the background mostly, with some small and a few larger pieces
    size[i] = field[i] ? lerp(S.tiny, r()) : lerp(kind < S.shares[0] ? S.tiny : kind < S.shares[0] + S.shares[1] ? S.small : S.larger, r())
    move[i * 4] = lerp(SNOW.drift.fall, r()) * (size[i] > 0.004 ? 1.2 : 1) // the bigger ones settle a little faster
    move[i * 4 + 1] = lerp(SNOW.drift.sway, r())
    move[i * 4 + 2] = (2 * Math.PI) / lerp(SNOW.drift.period, r())
    move[i * 4 + 3] = 2 * Math.PI * r()
  }
  return { count: n, field, pos, size, move }
}

const wrap = (v: number, a: number, b: number) => a + ((((v - a) % (b - a)) + (b - a)) % (b - a))
const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)))
  return t * t * (3 - 2 * t)
}

/**
 * Where flake i is at scene time t (s), and how much of it shows there (its fade near the box's sides, where it wraps
 * round): the same as the shader. A function of the clock alone, never of the scroll. `paths` are the beams' rest paths
 * (as the scene sets them) for the field.
 */
export function snowAt(f: Flakes, i: number, t: number, paths: readonly FieldPath[] = DEFAULT_PATHS) {
  const [fall, sway, rate, phase] = [f.move[i * 4], f.move[i * 4 + 1], f.move[i * 4 + 2], f.move[i * 4 + 3]]
  if (f.field[i]) {
    const P = SNOW.path
    const { lamp, dir, length } = paths[f.field[i] - 1]
    const along = (P.start + (1 - P.start) * f.pos[i * 3]) * length
    const across = along * P.slope + P.r0
    const p1 = new Vector3().crossVectors(dir, new Vector3(0, 0, 1)).normalize()
    const p2 = new Vector3().crossVectors(dir, p1)
    const W = P.wander
    const dx = wrap(phase * 0.05 + SNOW.drift.current * t + sway * Math.sin(rate * t + phase), -W / 2, W / 2)
    const dy = wrap(phase * 0.07 - fall * t + 0.4 * sway * Math.sin(0.7 * rate * t + 2 * phase), -W / 2, W / 2)
    const dz = 0.5 * sway * Math.cos(0.8 * rate * t + phase)
    const e = (d: number) => smooth(SNOW.fieldEdge.margin, SNOW.fieldEdge.margin + SNOW.fieldEdge.fade, d)
    const alpha = e(dx + W / 2) * e(W / 2 - dx) * e(dy + W / 2) * e(W / 2 - dy)
    const c = lamp.clone().addScaledVector(dir, along)
      .addScaledVector(p1, f.pos[i * 3 + 1] * across).addScaledVector(p2, f.pos[i * 3 + 2] * across).add(new Vector3(dx, dy, dz))
    return Object.assign(c, { alpha })
  }
  const { min, max } = SNOW.box
  const x = wrap(f.pos[i * 3] + SNOW.drift.current * t + sway * Math.sin(rate * t + phase), min[0], max[0])
  const y = wrap(f.pos[i * 3 + 1] - fall * t + 0.4 * sway * Math.sin(0.7 * rate * t + 2 * phase), min[1], max[1])
  const z = f.pos[i * 3 + 2] + 0.5 * sway * Math.cos(0.8 * rate * t + phase)
  const e = (d: number) => smooth(SNOW.edge.margin, SNOW.edge.margin + SNOW.edge.fade, d)
  const alpha = e(x - min[0]) * e(max[0] - x) * e(y - min[1]) * e(max[1] - y)
  return Object.assign(new Vector3(x, y, z), { alpha })
}

/** A beam's rest path, for the field along it: its lamp (world m), its unit direction, and how far it runs (m). */
export interface FieldPath {
  lamp: Vector3
  dir: Vector3
  length: number
}
export const DEFAULT_PATHS: readonly FieldPath[] = [
  { lamp: new Vector3(-0.1, -14.33, -3), dir: new Vector3(0.92, 0.3, 0.2).normalize(), length: 1.4 },
  { lamp: new Vector3(-0.1, -14.36, -3), dir: new Vector3(0.95, 0.1, 0.2).normalize(), length: 1.4 },
]

/** How visible a flake is in the dark water (0–1 of SNOW.ambient): a field flake not at all, the rest by size. */
export function ambientOf(size: number, field = false) {
  return field ? 0 : Math.min(1, (size / SNOW.ambientSize) ** 3)
}

/** The beams' shape, as the scene's BEAM (length m, each beam's spread rad and share) and the water's fade (1/m). */
export interface BeamShape {
  length: number
  spread: readonly [number, number]
  gain: readonly [number, number]
  sigma: number
}

/** Where the beams are this frame, as the scene sets them: how far out each one's front has come (m), and how far each
 *  one's copy is from its lamp (m). By default: fully out, no copy. */
export interface BeamState {
  front: readonly number[]
  copyDist: readonly number[]
}
const FREE: BeamState = { front: [1e3, 1e3], copyDist: [Infinity, Infinity] }

/**
 * The light the headlight beams put on a flake at p, exactly as the snow's shader: each beam the same soft Gaussian
 * tube that widens with distance as the beam shader draws, only as far as its front has come, spread over the tube's
 * width; toward and past the copy, along each beam, eased down (SNOW.nearCopy). `near` (0–1) is how much of that light
 * comes from close to the copy (the flake is drawn softer and capped lower there).
 */
export function flakeLight(p: Vector3, lamps: readonly Vector3[], dirs: readonly Vector3[], intensity: number, beam: BeamShape = DEFAULT_BEAM, at: BeamState = FREE) {
  let sum = 0
  let near = 0
  const v = new Vector3()
  const N = SNOW.nearCopy
  lamps.forEach((L, l) => {
    const D = dirs[l]
    v.subVectors(p, L)
    const along = v.dot(D)
    const r = v.addScaledVector(D, -along).length()
    const sigma = Math.max(along * beam.spread[l], 0.015)
    const fall = (Math.exp(-beam.sigma * 1.5 * along) / (1 + along * along * 0.3)) * smooth(0, 0.12, along) * (1 - smooth(beam.length * 0.45, beam.length, along))
    const reached = 1 - smooth(at.front[l] * 0.6, at.front[l], along)
    const k = smooth(N.from, N.to, along / at.copyDist[l])
    const light = (beam.gain[l] * Math.exp((-0.5 * r * r) / (sigma * sigma)) * fall * reached) / (0.35 + sigma * 2)
    sum += light * (1 - N.depth * k)
    near += light * k
  })
  return { light: sum * intensity, near: sum > 1e-5 ? Math.min(1, Math.max(0, near / (sum + 1e-5))) : 0 }
}

/** The light the headlight beams put on a point (0 outside them): flakeLight's light. */
export function beamLight(p: Vector3, lamps: readonly Vector3[], dirs: readonly Vector3[], intensity: number, beam: BeamShape = DEFAULT_BEAM, at: BeamState = FREE) {
  return flakeLight(p, lamps, dirs, intensity, beam, at).light
}
const DEFAULT_BEAM: BeamShape = { length: 4.5, spread: [(7 * Math.PI) / 180, (5 * Math.PI) / 180], gain: [1, 0.6], sigma: 0.16 }

const g = (n: number) => n.toFixed(6)

/**
 * The snow's one instanced draw. `beam` are the beam material's own uniforms (lamp positions and cursor-steered
 * directions, length, spread, intensity), `env` the scene's (clock, pixel angle, the water's fade).
 */
export function createMarineSnow(beam: Record<string, IUniform>, env: Record<string, IUniform>) {
  const flakes = seedSnow()
  const quad = new PlaneGeometry(2, 2)
  const geometry = new InstancedBufferGeometry()
  geometry.index = quad.index
  geometry.setAttribute('position', quad.getAttribute('position'))
  const seed = new Float32Array(flakes.count * 4)
  for (let i = 0; i < flakes.count; i++) seed.set([flakes.pos[i * 3], flakes.pos[i * 3 + 1], flakes.pos[i * 3 + 2], flakes.size[i]], i * 4)
  geometry.setAttribute('iSeed', new InstancedBufferAttribute(seed, 4))
  geometry.setAttribute('iMove', new InstancedBufferAttribute(flakes.move, 4))
  geometry.setAttribute('iField', new InstancedBufferAttribute(Float32Array.from(flakes.field), 1))
  geometry.instanceCount = flakes.count
  const B = SNOW.blur
  const v3 = (a: readonly number[]) => `vec3(${a.map(g).join(', ')})`
  const material = new ShaderMaterial({
    uniforms: {
      uTime: env.uTime, uPixelAngle: env.uPixelAngle, uSigma: env.uSigma,
      uLampPos: beam.uLampPos, uLampDir: beam.uLampDir, uLength: beam.uLength, uSpread: beam.uSpread, uGain: beam.uGain,
      uIntensity: beam.uIntensity, uColor: beam.uColor, uFront: beam.uFront, uCopyDist: beam.uCopyDist,
      uLevel: { value: 0 }, uDpr: { value: 1 },
      uFieldLamp: { value: DEFAULT_PATHS.map((p) => p.lamp.clone()) }, uFieldDir: { value: DEFAULT_PATHS.map((p) => p.dir.clone()) },
      uFieldLen: { value: new Vector2(DEFAULT_PATHS[0].length, DEFAULT_PATHS[1].length) },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uPixelAngle; // one drawn pixel as an angle (rad)
      uniform float uSigma;
      uniform vec3 uLampPos[2];
      uniform vec3 uLampDir[2];
      uniform float uLength;
      uniform vec2 uSpread;
      uniform vec2 uGain;
      uniform vec2 uFront; // how far out each beam's front has travelled (m)
      uniform vec2 uCopyDist; // how far each beam's copy is from its lamp (m)
      uniform float uIntensity;
      uniform float uLevel;
      uniform float uDpr;
      uniform vec3 uFieldLamp[2]; // the beams' rest paths, for the field along them: lamp, direction, length
      uniform vec3 uFieldDir[2];
      uniform vec2 uFieldLen;
      attribute vec4 iSeed; // background: start x, y, z (m); field: along its path (0–1), across it (unit disc); radius (m)
      attribute vec4 iMove; // fall (m/s), sway (m), sway rate (rad/s), phase (rad)
      attribute float iField; // 1, 2: the field along the upper, lower beam; 0: the background
      varying vec2 vUv;
      varying float vAlpha;
      varying float vLit;
      varying float vSoft;
      float gNear; // (set by beamAt) how close to the copy, along the beams, the light on it comes from (0–1)
      float wrapTo(float v, float a, float b) { return a + mod(v - a, b - a); }
      float edgeFade(float d, float field) {
        return field > 0.5 ? smoothstep(${g(SNOW.fieldEdge.margin)}, ${g(SNOW.fieldEdge.margin + SNOW.fieldEdge.fade)}, d)
                           : smoothstep(${g(SNOW.edge.margin)}, ${g(SNOW.edge.margin + SNOW.edge.fade)}, d);
      }
      float beamAt(vec3 p) {
        float sum = 0.0;
        float near = 0.0;
        for (int l = 0; l < 2; l++) {
          vec3 v = p - uLampPos[l];
          float along = dot(v, uLampDir[l]);
          float r = length(v - uLampDir[l] * along);
          float sigma = max(along * (l == 0 ? uSpread.x : uSpread.y), 0.015);
          float fall = exp(-uSigma * 1.5 * along) / (1.0 + along * along * 0.3)
                     * smoothstep(0.0, 0.12, along) * (1.0 - smoothstep(uLength * 0.45, uLength, along));
          float fr = l == 0 ? uFront.x : uFront.y;
          float reached = 1.0 - smoothstep(fr * 0.6, fr, along);
          float k = smoothstep(${g(SNOW.nearCopy.from)}, ${g(SNOW.nearCopy.to)}, along / (l == 0 ? uCopyDist.x : uCopyDist.y));
          float light = (l == 0 ? uGain.x : uGain.y) * exp(-0.5 * r * r / (sigma * sigma)) * fall * reached / (0.35 + sigma * 2.0);
          sum += light * (1.0 - ${g(SNOW.nearCopy.depth)} * k);
          near += light * k;
        }
        gNear = sum > 1e-5 ? clamp(near / (sum + 1e-5), 0.0, 1.0) : 0.0;
        return sum * uIntensity;
      }
      void main() {
        float t = uTime;
        float fall = iMove.x;
        float sway = iMove.y;
        float rate = iMove.z;
        float phase = iMove.w;
        vec3 c;
        float edge;
        if (iField > 0.5) {
          // along its beam's rest path, wandering a little where it is
          bool up = iField < 1.5;
          vec3 L = up ? uFieldLamp[0] : uFieldLamp[1];
          vec3 D = up ? uFieldDir[0] : uFieldDir[1];
          float along = (${g(SNOW.path.start)} + ${g(1 - SNOW.path.start)} * iSeed.x) * (up ? uFieldLen.x : uFieldLen.y);
          float across = along * ${g(SNOW.path.slope)} + ${g(SNOW.path.r0)};
          vec3 p1 = normalize(cross(D, vec3(0.0, 0.0, 1.0)));
          vec3 p2 = cross(D, p1);
          float W = ${g(SNOW.path.wander)};
          float dx = wrapTo(phase * 0.05 + ${g(SNOW.drift.current)} * t + sway * sin(rate * t + phase), -W * 0.5, W * 0.5);
          float dy = wrapTo(phase * 0.07 - fall * t + 0.4 * sway * sin(0.7 * rate * t + 2.0 * phase), -W * 0.5, W * 0.5);
          float dz = 0.5 * sway * cos(0.8 * rate * t + phase);
          c = L + D * along + (p1 * iSeed.y + p2 * iSeed.z) * across + vec3(dx, dy, dz);
          edge = edgeFade(dx + W * 0.5, 1.0) * edgeFade(W * 0.5 - dx, 1.0) * edgeFade(dy + W * 0.5, 1.0) * edgeFade(W * 0.5 - dy, 1.0);
        } else {
          vec3 lo = ${v3(SNOW.box.min)};
          vec3 hi = ${v3(SNOW.box.max)};
          c.x = wrapTo(iSeed.x + ${g(SNOW.drift.current)} * t + sway * sin(rate * t + phase), lo.x, hi.x);
          c.y = wrapTo(iSeed.y - fall * t + 0.4 * sway * sin(0.7 * rate * t + 2.0 * phase), lo.y, hi.y);
          c.z = iSeed.z + 0.5 * sway * cos(0.8 * rate * t + phase);
          edge = edgeFade(c.x - lo.x, 0.0) * edgeFade(hi.x - c.x, 0.0) * edgeFade(c.y - lo.y, 0.0) * edgeFade(hi.y - c.y, 0.0);
        }
        float dist = distance(c, cameraPosition);
        vec4 mv = viewMatrix * vec4(c, 1.0);
        float depth = max(-mv.z, 1e-3);
        // its size on the screen (device px): its own, or its blur toward the lens (focused on the sub), whichever is
        // larger, never under a fraction of a pixel (then fainter instead) nor over a small cap (no bokeh discs)
        float px = uPixelAngle;
        float own = iSeed.w / (depth * px);
        float blur = ${g(B.aperture)} * abs(1.0 / depth - ${g(1 / B.focus)}) / px;
        float lit = beamAt(c) * ${g(SNOW.gain)};
        // near the copy, along the light, a softer point: drawn a little wider (its light spread over it)
        float r = clamp(max(max(own, blur), gNear * ${g(SNOW.nearCopy.softPx)} * uDpr), ${g(B.minPx)} * uDpr, ${g(B.maxPx)} * uDpr);
        // the light it scatters is spread over the area it is drawn on
        float spread = min(1.0, (own * own + 0.6) / (r * r + 0.6));
        vSoft = clamp(max(blur / max(r, 1e-3), gNear), 0.0, 1.0);
        float dark = iField > 0.5 ? 0.0 : ${g(SNOW.ambient)} * min(1.0, pow(iSeed.w / ${g(SNOW.ambientSize)}, 3.0));
        vLit = lit / (lit + dark + 1e-4);
        // each flake its own: some catch the light more than others
        float albedo = 0.5 + 0.5 * fract(phase * 0.6180339 + iSeed.w * 397.0);
        // (never brighter than a soft highlight: no hard white points)
        // (and near the copy a lower cap still: no flake there outshines the words)
        vAlpha = uLevel * edge * spread * min(albedo * (dark + lit), mix(0.85, ${g(SNOW.nearCopy.cap)}, gNear)) * exp(-uSigma * 0.3 * dist);
        vUv = position.xy;
        // a quad r device pixels in radius, facing the camera
        mv.xy += position.xy * r * px * depth;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      varying vec2 vUv;
      varying float vAlpha;
      varying float vLit;
      varying float vSoft;
      void main() {
        float d2 = dot(vUv, vUv);
        if (d2 > 1.0) discard;
        // a soft speck; the out-of-focus ones flatter and softer still (never a ring)
        float a = mix(exp(-3.0 * d2), 0.55 * (1.0 - smoothstep(0.25, 1.0, d2)), vSoft) * (1.0 - smoothstep(0.8, 1.0, d2));
        vec3 dark = vec3(0.32, 0.45, 0.62); // faint, the deep water's own blue
        vec3 col = mix(dark, uColor, vLit) * a * vAlpha;
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    toneMapped: false,
  })
  const mesh = new Mesh(geometry, material)
  mesh.frustumCulled = false
  mesh.renderOrder = 1.7
  mesh.visible = false
  return {
    mesh,
    /** This frame: how much shows (0 hides the draw), and the pixel ratio. */
    update(level: number, dpr: number) {
      material.uniforms.uLevel.value = level
      material.uniforms.uDpr.value = dpr
      mesh.visible = level > 0
    },
    /** The beams' rest paths (upper, lower), for the field along them, for this viewport. */
    setField(paths: readonly FieldPath[]) {
      paths.forEach((p, b) => {
        material.uniforms.uFieldLamp.value[b].copy(p.lamp)
        material.uniforms.uFieldDir.value[b].copy(p.dir)
      })
      material.uniforms.uFieldLen.value.set(paths[0].length, paths[1].length)
    },
  }
}
