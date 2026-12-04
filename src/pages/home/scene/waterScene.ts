import {
  ACESFilmicToneMapping, AdditiveBlending, AlwaysStencilFunc, BufferAttribute, BufferGeometry, Color,
  DirectionalLight, DoubleSide, Euler, FramebufferTexture, Frustum, Group, HalfFloatType, HemisphereLight, LinearFilter, type Material, Mesh,
  MeshLambertMaterial,
  type MeshPhysicalMaterial, type MeshStandardMaterial, NotEqualStencilFunc, type Object3D, PerspectiveCamera,
  Matrix4, PlaneGeometry, PMREMGenerator, Quaternion, ReplaceStencilOp, Scene, ShaderMaterial, SRGBColorSpace, type Texture,
  Vector2, Vector3, Vector4, WebGLRenderer, WebGLRenderTarget,
} from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { aimAngles } from '../../../wailord/aim'
import { createLampMaterials, splitHeadlight } from '../../../wailord/headlights'
import { hover } from './poses'
import { MAX_STEP } from './spring'
import { FrameStats } from './stats'
import { applyWailordMaterials, createDiveMaterials } from '../../../wailord/materials'
import { findRig, spinProps, WAILORD_URL } from '../../../wailord/wailord'
import {
  depthShade, DIVE_BANK, emptyWorld, surfaceShare, heroGapAt, heroLift, lampLevels, rawScroll, LENS_PORT, stage5Light, type StageWorld,
  stageWorld, stageWorlds, WATER_STAGES,
} from './dive'
import { crossLevel, crossMask, crossProgress, CROSSING, crossingState, safeFactor } from './crossing'
import { Entry, ENTRY, entryHeight } from './entry'
import { Splash, SPLASH } from './splash'
import { createSplashParticles } from './splashRender'
import { dprCandidates, pickDpr, steadyCost } from './dprChoice'
import { FIRST_FRAME_SAMPLES, frameComplete } from './firstFrame'
import { GRID, maxCrest, oceanHeight } from './ocean'
import { BACKDROP_SHADER, BEAM_VOLUME_SHADER, CROSS_OPTICS_SHADER, SUB_PATCH, TRACE_VIEW_SHADER, WATER_SHADER } from './shaders'
import { createMarineSnow, snowLevel } from './marineSnow'
import { stage3Sunlight, sunLayout } from './sunlight'
import { hdrFor } from './tone'
import { VisualProgress } from './visualProgress'

/**
 * The homepage's WebGL scene: one persistent canvas, with the sub's springs and poses (./poses, ./spring) placed in a
 * world with a real ocean. Metres, +Y up (the model's +Z in Blender); the water is the XZ plane at y = 0 and never moves; the
 * camera only rises, sinks and pitches over the origin, looking down −Z. The sub is drawn at true size.
 */

const PROP_SPEED = 10 // rad/s
const AIM_LIMITS = { yaw: (12 * Math.PI) / 180, pitch: (8 * Math.PI) / 180 }
const AIM_DEPTH = 0.69 // the cursor is read on a plane this far from the camera toward the sub (as in the motion test)
/** One drawn frame's scroll state, for the debug overlay. */
/** What the page needs of each drawn frame; topWet: how much of the strip behind the navbar is under the lens's waterline. */
export interface FrameReadout { rawScroll: number; visual: number; lens: number; beams: number; wet: number; topWet: number }

const BANK = 0.38 // rad of roll per m/s of sideways travel
const MAX_BANK = (6 * Math.PI) / 180
const REFLECT_SCALE = 0.4 // planar reflection resolution (it is blurred and broken up by the waves anyway)
// The surroundings traced through the surface near it are drawn into a texture behind the sub: tall and narrow, since
// the air/water edges there run nearly level (fine rows keep them from stepping; filtering smooths along them), and
// with a fixed number of texels, so the cost does not grow with the window.
const TRACE_ROWS = 0.55 // of the drawn rows
const TRACE_TEXELS = 1.0e5

/** On-screen palette (the tone mapper's input is derived from these, see tone.ts). */
const PALETTE = {
  zenith: '#79aedb', horizon: '#dce5e7', haze: '#d5dfe2', // sky
  body: '#0e3544', scatter: '#1b5f68', // the sea seen from above: restrained blue-teal
  shallow: '#2689bd', deep: '#020a18', // the water from inside: cyan-blue near the surface → deep navy
}
const SUN = new Vector3(-4, 5, 3).normalize() // the key light's direction

/**
 * The Stage 5 visibility light (see dive.stage5Light for when): a soft cool light from just above the picture, steep
 * across the sub's top, so it catches the edges of the frame, the thrusters and both side fans while the round silver
 * cylinders (which face sideways, not up) take little of it; it lights none of the water (only the sub's materials
 * take scene lights).
 */
const STAGE5_LIGHT = { graze: 8, color: '#bcd4ff', from: new Vector3(0, 4, 0.5) }

/**
 * Stage 4 headlight volumes: how far they reach (m), and per beam (the broader, brighter one through the copy's label
 * and headline, the softer one through its body and CTA) the soft cone (rad) and share of the light; the brightness;
 * how far the cursor may steer them off the copy (rad).
 */
const BEAM = {
  length: 4.5, spread: [(7 * Math.PI) / 180, (5 * Math.PI) / 180], gain: [1, 0.6], intensity: 0.65, color: '#b9d3ff',
  /** brightest by the lamps (extra light, over how far, m), fading on toward the copy and beyond (1/m²) */
  near: [5, 0.3], far: 0.5,
  /** a broad soft wash around each beam (its share of the light, and its width against the beam's own) */
  wash: [0.12, 2],
  /** how far out the beams' front travels as they come on, as a share of the way from the lamps to the copy */
  reach: 1.5,
}
/** How far the marine snow's field runs along each beam, as a share of the way from its lamp to its part of the copy. */
const FIELD_REACH = 1.15
/** Where on the Stage 4 copy each beam's axis passes (CSS px boxes): the label and headline, and the body and CTA. */
export interface CopyTargets {
  upper: { left: number; top: number; right: number; bottom: number }
  lower: { left: number; top: number; right: number; bottom: number }
}
/** How quickly the sub settles back after the water under it drops (1/s); it rises with a crest at once. */

interface Lamp {
  node: Object3D
  rest: Quaternion
  yaw: number
  pitch: number
  /** the lens centre, in the lamp's own space */
  lens: Vector3
}

export type WaterPhase = 'above' | 'entry' | 'underwater'

export interface WaterStats {
  fps: number
  p50: number
  p95: number
  max: number
  long: number
  drawCalls: number
  triangles: number
  geometries: number
  textures: number
  programs: number
  meshes: number
  dpr: number
  canvas: [number, number]
  gpu: string
  model: { bytes: number; loadMs: number; triangles: number; meshesInFile: number }
  progress: number
  cpu: { p50: number; p95: number }
  phase: WaterPhase
  reflection: boolean
  cameraY: number
}

/** A fan of rings in front of the camera: dense near it, sparse toward the horizon (see GRID). */
export function buildWaterGeometry() {
  const { inner, outer, rings, segments, halfAngle } = GRID
  const growth = Math.pow(outer / inner, 1 / rings)
  const cols = segments + 1
  const pos = new Float32Array((rings + 1) * cols * 3)
  let n = 0
  for (let j = 0, r = inner; j <= rings; j++, r *= growth) {
    for (let s = 0; s <= segments; s++) {
      const a = -halfAngle + (2 * halfAngle * s) / segments
      pos[n++] = r * Math.sin(a)
      pos[n++] = 0
      pos[n++] = -r * Math.cos(a)
    }
  }
  const idx = new Uint32Array(rings * segments * 6)
  n = 0
  for (let j = 0; j < rings; j++) {
    for (let s = 0; s < segments; s++) {
      const a = j * cols + s
      const b = a + 1
      const c = a + cols
      const d = c + 1
      idx[n++] = a; idx[n++] = b; idx[n++] = c // faces +Y: front-facing from above
      idx[n++] = b; idx[n++] = d; idx[n++] = c
    }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(pos, 3))
  g.setIndex(new BufferAttribute(idx, 1))
  return g
}

export class WaterScene {
  readonly renderer: WebGLRenderer
  private readonly scene = new Scene()
  private readonly camera = new PerspectiveCamera(24, 1, 0.02, 1200)
  private readonly world = new Group() // mirrored for the reflection pass
  private readonly sub = new Group()
  private readonly hemi = new HemisphereLight('#e3f2ff', '#1f5a94', 0.8)
  private readonly key = new DirectionalLight('#fff6ea', 2.4)
  private readonly rim = new DirectionalLight('#d4e9ff', 0.6)
  private readonly fill = new DirectionalLight('#a9c8f2', 0) // sub-only fill for the dark Stages 4–5
  private readonly graze = new DirectionalLight(STAGE5_LIGHT.color, 0) // Stage 5 only (STAGE5_LIGHT)
  private readonly frameStats = new FrameStats(2000)
  private readonly work: number[] = []
  /** pixel ratio, chosen once at load (see chooseDpr) and then held */
  private dpr: number
  private readonly reflectRT: WebGLRenderTarget
  private readonly traceDryRT: WebGLRenderTarget // the traced view in the air (above the lens's waterline)
  private readonly traceWetRT: WebGLRenderTarget // and in the water (below it)
  private readonly traceSide = { value: 0 }
  private traceSides = { dry: true, wet: true }
  private readonly traceScene = new Scene()
  private readonly envTexture: Texture

  /** shared by the backdrop, the water, the sub's patched materials and the beams */
  private readonly env = {
    uTime: { value: 0 },
    uZenith: { value: hdrFor(PALETTE.zenith) },
    uHorizon: { value: hdrFor(PALETTE.horizon) },
    uHaze: { value: hdrFor(PALETTE.haze) },
    uSunDir: { value: SUN.clone() },
    uShallow: { value: hdrFor(PALETTE.shallow) },
    uDeep: { value: hdrFor(PALETTE.deep) },
    uDepthScale: { value: 3.4 },
    uSigma: { value: 0.16 }, // 1/m: how quickly things fade into the water
    uCamDepth: { value: 0 },
    uSkyLight: { value: 1 },
    uDome: { value: LENS_PORT },
    uCamSide: { value: 1 },
    uTopW: { value: 1 },
    uBotW: { value: 0 },
    uSafe: { value: 0 },
    uHole: { value: 0 },
    uPixelAngle: { value: 0.0005 },
    uTraceOn: { value: 0 },
    uTraceFar: { value: 0 },
    uTraceAbove: { value: CROSSING.lift },
    uTraceBelow: { value: -CROSSING.lift },
    uBody: { value: hdrFor(PALETTE.body) },
    uScatter: { value: hdrFor(PALETTE.scatter) },
    uHazeDensity: { value: 0.006 },
    uMaxCrest: { value: maxCrest(0) },
    uShafts: { value: 0 },
    uSurfVis: { value: 1 },
    uCrossY: { value: crossLevel(0) }, // the lens crossing's band on the screen this frame (see crossing.ts CROSS)
    uScreen: { value: new Vector2(1, 1) }, // the drawing buffer's size, px
    uDebugView: { value: 0 }, // review only (see setDebugView)
    // the water's reaction to the sub going in (see ./entry; all off at rest)
    uEntryFoot: { value: new Vector4(0, 0, 1, 0) },
    uEntryHalf: { value: new Vector2(0.45, 0.3) },
    uEntryAmp: { value: new Vector4(0, 0, 0, 0) },
    uEntryRingAt: { value: new Vector4(0, 0, 1, 0) },
    uEntryRing: { value: new Float32Array(ENTRY.ring.samples) },
    uEntryFront: { value: new Vector4(0, 0, 0, 0) },
    uSplash: { value: new Vector4(0, 0, 0, 0) }, // the entry's foam (see ./splash; off at rest)
    uSplashFoam: { value: new Float32Array(SPLASH.foam.clusters * 4) },
    uSplashBoil: { value: new Float32Array(SPLASH.boil.max * 4) },
    // Stage 3's sunlight (see ./sunlight): off outside Stage 3, placed for the screen's aspect in resize()
    uSun: { value: 0 },
    uSunSource: { value: new Vector2() },
    uSunShaft: { value: sunLayout(1).shafts.map(() => new Vector4()) },
    uSunCalm: { value: new Vector2() },
  }
  private readonly subUniforms = {
    ...this.env,
    uAbsorb: { value: new Vector3(0.3, 0.075, 0.05) }, // 1/m, red is absorbed first
    uAbsorbMax: { value: 5 },
    // seen from above, the submerged part takes on the water's body colour (uBody) with depth, as the surface around it does
    uBodyDepth: { value: 3 }, // 1/m
    uEntryFoam: { value: 0 }, // foam may form where the hull meets the water (only while the sub goes in)
  }
  private readonly backdrop: ShaderMaterial
  private readonly water: ShaderMaterial
  private readonly waterMesh: Mesh
  private readonly beams: ShaderMaterial
  private readonly snow: ReturnType<typeof createMarineSnow>
  private readonly beamMesh: Mesh

  private props: Object3D[] = []
  /** cheap matte stand-ins for the finishes, used only in the (blurred, half-res) reflection */
  private readonly matte = new Map<Material, Material>()
  private subMeshes: Mesh[] = []
  private lamps: Lamp[] = []
  private lens: MeshPhysicalMaterial | null = null
  private points: Vector3[] = []
  private extentPoints: Vector3[] = [] // a sparse subset, for the sub's height range every frame
  private bottomPoints: Vector3[] = [] // the underside (model space), for keeping clear of the waves
  private rideLift = 0 // m the hero ride moved the sub this frame
  private subTop = 0
  private subBottom = 0
  private worlds: StageWorld[] = []
  private readonly near = emptyWorld() // scratch: the path just either side of the visual progress (for the lean)
  // the water's reaction to the sub going in (Hero → Stage 2): its moments on the path (./entry), and the reaction
  // itself, fired once and run on the clock (./splash)
  private ducts: Vector3[] = []
  private entry: Entry | null = null
  private splash: Splash | null = null
  private readonly particles = createSplashParticles(this.env, SPLASH.bubbles.max)
  private entryAbove = 0
  private wet = 0
  /** review only: whether the entry's reaction is drawn */
  private splashOn = true
  private sunOn = true
  private snowOn = true
  private hoverNow = { x: 0, y: 0, roll: 0, pitch: 0 }
  /** review only: a fixed scene clock (s), so the same moment can be drawn with and without each effect */
  private frozenAt: number | null = null
  private bankNow = 0

  /** the one progress everything scroll-driven is drawn from; it follows the raw scroll (created on the first frame) */
  private visual: VisualProgress | null = null
  private readonly view = emptyWorld() // what is drawn: sub position, camera, orientation, all at the visual progress
  private readonly turn = new Quaternion()
  private lights = { lens: 0, beams: 0, reach: 0 }
  private lampRead: FrameReadout = { rawScroll: 0, visual: 0, lens: 0, beams: 0, wet: 0, topWet: 0 }
  private scrollEnd: number | null = null
  private topStrip: [number, number] = [26, 56]
  // the optics of the lens crossing: the finished picture copied, then bent, softened and rippled inside the band only
  private readonly opticsScene = new Scene()
  private readonly optics: ShaderMaterial
  private frameTex = new FramebufferTexture(1, 1)
  private crossP = 0 // how far through the lens crossing this frame is (0 in the air – 1 in the water)
  private frameCb: ((frame: FrameReadout) => void) | null = null
  private spin = 0
  private reflecting = false
  private time = 0

  private readonly pointer = new Vector2()
  private pointerActive = false
  /** the Stage 4 copy's two beam targets (screen fractions: label and headline, body and CTA), or none */
  private copyTargets: [Vector2, Vector2] | null = null
  /** which lamp throws the upper beam (the one higher on the screen at Stage 4's rest), and which the lower */
  private beamOrder: [number, number] = [0, 1]
  /** how far the cursor has turned the beams off the copy (rad, in the picture's plane), eased toward its goal */
  private steer = 0
  private raf = 0
  private last = 0
  private start = 0
  private ready = false
  private firstFrame: (() => void) | null = null
  private firstFrameDone = false
  /** the page has finished showing the canvas: the clock starts with the next frame (see startMotion) */
  private moving = false
  private failure: { reason: string; error?: unknown } | null = null
  private failCb: ((reason: string, error?: unknown) => void) | null = null
  private model = { bytes: 0, loadMs: 0, triangles: 0, meshesInFile: 0 }
  private gpu = ''
  private disposed = false
  /** measured frame cost (ms) per pixel ratio tried at load */
  private readonly dprCosts: Record<number, number> = {}

  // scratch
  private readonly hq = new Quaternion()
  private readonly he = new Euler()
  private readonly v1 = new Vector3()
  private readonly v2 = new Vector3()
  private readonly c1 = new Color()
  private readonly fwd = new Vector3()

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, stencil: true, alpha: false, powerPreference: 'high-performance' })
    // a shader that does not compile or link, or a lost GPU context, ends the scene (the page falls back to static)
    this.renderer.debug.onShaderError = (gl, program, vs, fs) => {
      const log = [gl.getProgramInfoLog(program), gl.getShaderInfoLog(vs), gl.getShaderInfoLog(fs)].filter(Boolean).join('\n')
      this.fail('shader', new Error(log || 'shader compile/link failed'))
    }
    canvas.addEventListener('webglcontextlost', this.onContextLost)
    this.dpr = dprCandidates(window.devicePixelRatio || 1, window.innerWidth, window.innerHeight)[0]
    this.renderer.setPixelRatio(this.dpr)
    this.renderer.outputColorSpace = SRGBColorSpace
    this.renderer.toneMapping = ACESFilmicToneMapping
    this.renderer.info.autoReset = false // counts every pass of a frame (reflection + main)
    const gl = this.renderer.getContext()
    const dbg = gl.getExtension('WEBGL_debug_renderer_info')
    this.gpu = String(dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER))

    const pmrem = new PMREMGenerator(this.renderer)
    this.envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    this.scene.environment = this.envTexture
    pmrem.dispose()

    this.reflectRT = new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: true })
    this.traceDryRT = new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false })
    this.traceWetRT = new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false })
    const traceQuad = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({
      ...TRACE_VIEW_SHADER,
      uniforms: {
        ...this.env, uProjInv: { value: this.camera.projectionMatrixInverse }, uCamWorld: { value: this.camera.matrixWorld },
        uTraceWetSide: this.traceSide,
      },
      depthTest: false, depthWrite: false, toneMapped: false,
    }))
    traceQuad.frustumCulled = false
    this.traceScene.add(traceQuad)

    // sky / underwater backdrop behind everything
    this.backdrop = new ShaderMaterial({
      ...BACKDROP_SHADER,
      uniforms: {
        ...this.env, uProjInv: { value: this.camera.projectionMatrixInverse }, uCamWorld: { value: this.camera.matrixWorld },
        uTracedDry: { value: this.traceDryRT.texture }, uTracedWet: { value: this.traceWetRT.texture }, uDrawSize: { value: new Vector2(1, 1) },
      },
      depthWrite: false, // depth-tested and drawn after the sub and the water: only pixels nothing else covers are shaded
    })
    const back = new Mesh(new PlaneGeometry(2, 2), this.backdrop)
    back.frustumCulled = false
    back.renderOrder = 1.5

    // the optics of the lens crossing, drawn over the finished picture while it is under way (see renderOptics)
    this.optics = new ShaderMaterial({
      ...CROSS_OPTICS_SHADER,
      uniforms: { uFrame: { value: this.frameTex }, uCrossY: this.env.uCrossY, uScreen: this.env.uScreen, uTime: this.env.uTime },
      depthTest: false, depthWrite: false, toneMapped: false,
    })
    const opticsQuad = new Mesh(new PlaneGeometry(2, 2), this.optics)
    opticsQuad.frustumCulled = false
    this.opticsScene.add(opticsQuad)

    // the ocean: opaque, depth-tested, and never drawn over the sub (stencil): the sub shades its own submerged part
    this.water = new ShaderMaterial({
      ...WATER_SHADER,
      uniforms: {
        ...this.env,
        uReflection: { value: this.reflectRT.texture },
        uReflectOn: { value: 0 },
        uReflectGain: { value: 0.35 },
        uResolution: { value: new Vector2(1, 1) },
        uTracedDry: { value: this.traceDryRT.texture }, uDrawSize: this.backdrop.uniforms.uDrawSize,
      },
      side: DoubleSide,
      stencilWrite: true, stencilRef: 1, stencilFunc: NotEqualStencilFunc,
    })
    this.waterMesh = new Mesh(buildWaterGeometry(), this.water)
    this.waterMesh.frustumCulled = false
    this.waterMesh.renderOrder = 1

    // Stage 4 headlights: soft light volumes over the backdrop (no cone geometry)
    this.beams = new ShaderMaterial({
      ...BEAM_VOLUME_SHADER,
      uniforms: {
        uProjInv: { value: this.camera.projectionMatrixInverse }, uCamWorld: { value: this.camera.matrixWorld },
        uLampPos: { value: [new Vector3(), new Vector3()] }, uLampDir: { value: [new Vector3(1, 0, 0), new Vector3(1, 0, 0)] },
        uLength: { value: BEAM.length }, uSpread: { value: new Vector2(BEAM.spread[0], BEAM.spread[1]) },
        uGain: { value: new Vector2(BEAM.gain[0], BEAM.gain[1]) },
        uNear: { value: new Vector2(BEAM.near[0], BEAM.near[1]) }, uFar: { value: BEAM.far },
        uWash: { value: new Vector2(BEAM.wash[0], BEAM.wash[1]) },
        uFront: { value: new Vector2(1e3, 1e3) }, uCopyDist: { value: new Vector2(1, 1) },
        uIntensity: { value: 0 }, uSigma: this.env.uSigma, uColor: { value: new Color(BEAM.color) },
      },
      // not depth-tested (the far water surface must never clip them into a hard horizontal edge): the stencil
      // alone keeps them off the sub itself
      transparent: true, blending: AdditiveBlending, depthWrite: false, depthTest: false, toneMapped: false,
      stencilWrite: true, stencilRef: 1, stencilFunc: NotEqualStencilFunc,
    })
    this.beamMesh = new Mesh(new PlaneGeometry(2, 2), this.beams)
    this.beamMesh.frustumCulled = false
    this.beamMesh.renderOrder = 1.6
    this.beamMesh.visible = false
    // Stage 4's marine snow: one instanced draw, lit by the beams' own uniforms (so it follows the cursor-steered beams)
    this.snow = createMarineSnow(this.beams.uniforms, this.env)

    this.key.position.set(-4, 5, 3)
    this.rim.position.set(3, 1, -4)
    this.fill.position.set(-1.5, 0.6, 4) // from the camera's side
    this.graze.position.copy(STAGE5_LIGHT.from)
    for (const l of [this.hemi, this.key, this.rim]) l.layers.enable(1) // lights also light the reflection pass
    this.world.add(this.sub)
    this.scene.add(back, this.waterMesh, this.beamMesh, this.hemi, this.key, this.rim, this.fill, this.graze, this.world)
    this.scene.add(this.particles.mesh, this.snow.mesh)
    this.camera.position.set(0, 0.15, 0)
  }

  /**
   * Called once, after the first complete frame (the sub and the ocean, every shader compiled; see ./firstFrame) has
   * been drawn, checked and presented.
   */
  onFirstFrame(cb: () => void) {
    this.firstFrame = cb
  }

  /**
   * The page has finished handing over to the canvas (the loading picture is gone): the clock and the propellers start
   * with the next frame, from 0. Until then every frame is the loading picture's moment (only the scroll moves it).
   */
  startMotion() {
    this.moving = true
  }

  /**
   * Called once if the scene cannot go on (a shader that will not compile, a lost GPU context, an error in a frame):
   * the loop has stopped, and the page should drop the canvas for its static version. Called at once if that has
   * already happened.
   */
  onFailure(cb: (reason: string, error?: unknown) => void) {
    this.failCb = cb
    if (this.failure) cb(this.failure.reason, this.failure.error)
  }

  private readonly onContextLost = () => this.fail('context', new Error('WebGL context lost'))

  private fail(reason: string, error?: unknown) {
    if (this.failure || this.disposed) return
    this.failure = { reason, error }
    cancelAnimationFrame(this.raf)
    this.failCb?.(reason, error)
  }

  /** Called after every drawn frame with that frame's raw scroll, visual progress and headlight levels (debug overlay). */
  onFrame(cb: (frame: FrameReadout) => void) {
    this.frameCb = cb
  }

  /**
   * Where the dive's scroll ends: the page offset (px) of the bottom of its last stage. The raw scroll, and so the visual
   * progress, is read against this rather than the page's height, so content after the dive never stretches or
   * retimes it (null: the page's height, the dive being the whole page).
   */
  setScrollEnd(px: number | null) {
    this.scrollEnd = px
  }

  /** Loads the GLB once, applies the finishes by part name, merges the parts that never move, compiles shaders. */
  async load(url = WAILORD_URL) {
    const t0 = performance.now()
    const gltf = await new GLTFLoader().loadAsync(url)
    if (this.disposed) return
    this.model.loadMs = performance.now() - t0
    const entry = performance.getEntriesByName(new URL(url, location.href).href)[0] as PerformanceResourceTiming | undefined
    this.model.bytes = entry?.decodedBodySize || entry?.encodedBodySize || 0
    const root = gltf.scene
    root.traverse((o) => {
      const m = o as Mesh
      if (!m.isMesh) return
      this.model.meshesInFile++
      this.model.triangles += (m.geometry.index ? m.geometry.index.count : m.geometry.getAttribute('position').count) / 3
    })

    applyWailordMaterials(root, createDiveMaterials())
    const lampMats = createLampMaterials()
    this.lens = lampMats[2] as MeshPhysicalMaterial
    this.lens.emissive.set('#fff1d6')
    const lampNodes = ['headlight_L', 'headlight_R'].map((n) => root.getObjectByName(n)).filter((o): o is Mesh => !!o)
    for (const l of lampNodes) splitHeadlight(l, lampMats)
    this.props = findRig(root).props
    // the propellers get their own slightly lighter satin black, so the rim light catches them as they spin
    const propMat = (this.props[0] as Mesh | undefined)?.material as MeshStandardMaterial | undefined
    if (propMat) {
      const lifted = propMat.clone()
      lifted.color.set('#2b3036')
      lifted.metalness = 0.35
      lifted.roughness = 0.42
      lifted.name = 'prop_satin_black'
      for (const p of this.props) (p as Mesh).material = lifted
    }

    root.updateMatrixWorld(true)
    // the thruster ducts (open cavities the trapped air comes out of on the way in), before the parts are merged
    this.ducts = Array.from({ length: 8 }, (_, i) => root.getObjectByName(`thruster_${i + 1}`))
      .filter((o): o is Object3D => !!o)
      .map((o) => o.getWorldPosition(new Vector3()))
    const keep = new Set<Object3D>([...this.props, ...lampNodes])
    for (const o of keep) root.attach(o)
    const byMaterial = new Map<Material, BufferGeometry[]>()
    const originals = new Set<BufferGeometry>()
    root.traverse((o) => {
      const m = o as Mesh
      if (!m.isMesh || keep.has(m)) return
      originals.add(m.geometry)
      const g = new BufferGeometry()
      g.setAttribute('position', m.geometry.getAttribute('position'))
      g.setAttribute('normal', m.geometry.getAttribute('normal'))
      g.setIndex(m.geometry.getIndex())
      g.applyMatrix4(m.matrixWorld)
      const mat = m.material as Material
      if (!byMaterial.has(mat)) byMaterial.set(mat, [])
      byMaterial.get(mat)!.push(g)
    })
    for (const child of [...root.children]) if (!keep.has(child)) root.remove(child)
    for (const [mat, geos] of byMaterial) {
      const merged = mergeGeometries(geos, false)
      if (merged) root.add(new Mesh(merged, mat))
      for (const g of geos) g.dispose()
    }
    for (const g of originals) g.dispose()

    // every finish learns about the water, marks the stencil and is drawn in the reflection pass too
    const patched = new Set<Material>()
    root.traverse((o) => {
      const m = o as Mesh
      if (!m.isMesh) return
      m.layers.enable(1)
      for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
        if (patched.has(mat)) continue
        patched.add(mat)
        this.patchSubMaterial(mat as MeshStandardMaterial)
        this.matte.set(mat, matteFor(mat as MeshStandardMaterial))
      }
      this.subMeshes.push(m)
    })

    this.points = silhouette(root)
    this.extentPoints = this.points.filter((_, i) => i % 12 === 0)
    const minY = Math.min(...this.points.map((p) => p.y))
    const under = this.points.filter((p) => p.y < minY + 0.05)
    this.bottomPoints = under.filter((_, i) => i % Math.max(1, Math.floor(under.length / 24)) === 0)
    this.splash = new Splash({ points: this.points, bottom: this.bottomPoints, ducts: this.ducts })
    this.lamps = lampNodes.map((node) => {
      node.geometry.computeBoundingBox()
      const bb = node.geometry.boundingBox!
      const lens = new Vector3(bb.max.x, (bb.min.y + bb.max.y) / 2, (bb.min.z + bb.max.z) / 2)
      return { node, rest: node.quaternion.clone(), yaw: 0, pitch: 0, lens }
    })
    this.sub.add(root)
    this.resize()
    this.update(0, 0) // put everything where the page is before compiling and drawing
    // compile every shader now, including those of things that are hidden at first (the Stage 4 beams), so none of
    // them compiles mid-scroll
    const hidden: Object3D[] = []
    this.scene.traverse((o) => { if (!o.visible) { hidden.push(o); o.visible = true } })
    await this.renderer.compileAsync(this.scene, this.camera)
    for (const o of hidden) o.visible = false
    if (this.disposed) return
    this.chooseDpr()
    // draw the entry's particles once now, under the poster, so the GPU has everything it needs for them before the sub
    // first goes in (their first real frame then never waits); nothing of them is visible here
    this.particles.warm(this.sub.position.x, this.sub.position.y - 1, this.sub.position.z)
    // the same for the crossing: both traced views (each into its own target, at the final resolution), the picture
    // half way through it and its optics, so the first frames at the surface never wait for them either
    const traceOn = this.env.uTraceOn.value
    const crossY = this.env.uCrossY.value
    this.env.uTraceOn.value = 1
    this.env.uCrossY.value = crossLevel(0.5)
    this.traceSides = { dry: true, wet: true }
    this.renderTrace()
    this.renderer.render(this.scene, this.camera)
    this.renderOptics()
    this.renderer.getContext().finish()
    this.env.uTraceOn.value = traceOn
    this.env.uCrossY.value = crossY
    this.particles.hide()
    this.ready = true
  }

  private patchSubMaterial(mat: MeshStandardMaterial) {
    mat.stencilWrite = true
    mat.stencilRef = 1
    mat.stencilFunc = AlwaysStencilFunc
    mat.stencilZPass = ReplaceStencilOp
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.subUniforms)
      shader.vertexShader = SUB_PATCH.vertexDecl + shader.vertexShader.replace(
        '#include <project_vertex>', `#include <project_vertex>\n${SUB_PATCH.vertexMain}`,
      )
      shader.fragmentShader = SUB_PATCH.fragmentDecl + shader.fragmentShader.replace(
        '#include <opaque_fragment>', `#include <opaque_fragment>\n${SUB_PATCH.fragmentMain}`,
      )
    }
    mat.customProgramCacheKey = () => 'realtime-water-sub-v4'
    mat.needsUpdate = true
  }

  /**
   * Picks the pixel ratio once, while the poster still covers the canvas: renders the heaviest kind of frame (the
   * water crossing: the reflection, both sides of the surface, and the surroundings traced from above and below) at
   * each candidate, waits for the GPU and keeps the sharpest ratio that fits. It is never changed afterwards, so the
   * picture never pulses in sharpness.
   */
  private chooseDpr() {
    const gl = this.renderer.getContext()
    const px = new Uint8Array(4)
    const e = this.env
    const keys = ['uCrossY', 'uTopW', 'uBotW', 'uSafe', 'uCamSide', 'uTraceOn', 'uTraceAbove', 'uTraceBelow'] as const
    const saved = keys.map((k) => e[k].value)
    const water = this.waterMesh.visible
    const refl = this.reflecting
    const heaviest = { uCrossY: crossLevel(0.5), uTopW: 0.5, uBotW: 0.5, uSafe: 1, uCamSide: 0.5, uTraceOn: 1, uTraceAbove: 0.003, uTraceBelow: -0.003 }
    for (const k of keys) e[k].value = heaviest[k]
    this.waterMesh.visible = true
    this.reflecting = true
    this.water.uniforms.uReflectOn.value = 1
    const sides = this.traceSides
    this.traceSides = { dry: true, wet: true }
    const once = () => {
      this.renderReflection()
      this.renderTrace()
      this.renderer.render(this.scene, this.camera)
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px) // waits for the GPU
    }
    const round = () => {
      for (let i = 0; i < 3; i++) once()
      const times: number[] = []
      for (let i = 0; i < 7; i++) {
        const t0 = performance.now()
        once()
        times.push(performance.now() - t0)
      }
      times.sort((a, b) => a - b)
      return times[3]
    }
    const cost = (dpr: number) => {
      this.dpr = dpr
      this.resize()
      const c = steadyCost(round)
      this.dprCosts[dpr] = +c.toFixed(2)
      return c
    }
    this.dpr = pickDpr(dprCandidates(window.devicePixelRatio || 1, window.innerWidth, window.innerHeight), cost)
    this.resize()
    keys.forEach((k, i) => { e[k].value = saved[i] })
    this.traceSides = sides
    this.waterMesh.visible = water
    this.reflecting = refl
    this.water.uniforms.uReflectOn.value = refl ? 1 : 0
  }

  resize() {
    const w = window.innerWidth
    const h = window.innerHeight
    this.renderer.setPixelRatio(this.dpr)
    this.renderer.setSize(w, h, false)
    const bw = Math.max(1, Math.round(w * this.dpr * REFLECT_SCALE))
    const bh = Math.max(1, Math.round(h * this.dpr * REFLECT_SCALE))
    this.reflectRT.setSize(bw, bh)
    const rows = Math.max(1, Math.round(h * this.dpr * TRACE_ROWS))
    const cols = Math.max(1, Math.min(Math.round(w * this.dpr), Math.round(TRACE_TEXELS / rows)))
    this.traceDryRT.setSize(cols, rows)
    this.traceWetRT.setSize(cols, rows)
    this.renderer.getDrawingBufferSize(this.water.uniforms.uResolution.value)
    this.renderer.getDrawingBufferSize(this.backdrop.uniforms.uDrawSize.value)
    const screen = this.renderer.getDrawingBufferSize(this.env.uScreen.value)
    if (this.frameTex.image.width !== screen.x || this.frameTex.image.height !== screen.y) {
      this.frameTex.dispose()
      this.frameTex = new FramebufferTexture(screen.x, screen.y)
      this.frameTex.minFilter = LinearFilter
      this.frameTex.magFilter = LinearFilter
      this.optics.uniforms.uFrame.value = this.frameTex
    }
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    const sun = sunLayout(w / h)
    this.env.uSunSource.value.fromArray(sun.source)
    sun.shafts.forEach((s, i) => this.env.uSunShaft.value[i].fromArray(s))
    this.env.uSunCalm.value.fromArray(sun.calm)
    if (this.points.length) {
      this.worlds = stageWorlds(this.points, w, h)
      // the water entry's moments come from the sub's path against the surface, which the framing just changed
      this.entry = new Entry(this.worlds, this.points.filter((_, i) => i % 6 === 0), this.ducts)
      this.restBeams()
    }
  }

  /** A point on the screen (fractions, y down), in the world at the depth of `depthOf` from camera `cam`. */
  private screenPoint(cam: PerspectiveCamera, x: number, y: number, depthOf: Vector3, out: Vector3) {
    const fwd = cam.getWorldDirection(new Vector3())
    const ray = new Vector3(x * 2 - 1, 1 - y * 2, 0.5).unproject(cam).sub(cam.position).normalize()
    const along = new Vector3().subVectors(depthOf, cam.position).dot(fwd)
    return out.copy(cam.position).addScaledVector(ray, along / Math.max(ray.dot(fwd), 1e-3))
  }

  /**
   * Stage 4 at rest (its framing for this viewport, no hover): which lamp is the higher on the screen (it throws the
   * upper beam), and the water the beams cross from the lamps to the copy and a little past it, however the cursor
   * steers them, which the marine snow's field fills.
   */
  private restBeams() {
    if (this.worlds.length < 4 || !this.lamps.length) return
    const w4 = this.worlds[3]
    const keep = { p: this.sub.position.clone(), q: this.sub.quaternion.clone() }
    this.sub.position.copy(w4.sub)
    this.sub.quaternion.copy(w4.q)
    this.sub.updateMatrixWorld(true)
    const lamps = this.lamps.map((l) => l.lens.clone().applyMatrix4(l.node.matrixWorld))
    this.sub.position.copy(keep.p)
    this.sub.quaternion.copy(keep.q)
    this.sub.updateMatrixWorld(true)
    const cam = new PerspectiveCamera(w4.fov, window.innerWidth / window.innerHeight, 0.05, 100)
    cam.position.set(0, w4.camY, 0)
    cam.rotation.set(w4.pitch, 0, 0)
    cam.updateMatrixWorld()
    cam.updateProjectionMatrix()
    const ys = lamps.map((p) => p.clone().project(cam).y)
    this.beamOrder = ys.length > 1 && ys[1] > ys[0] ? [1, 0] : [0, 1]
    if (!this.copyTargets) return
    this.snow.setField(this.copyTargets.map((t, b) => {
      const lamp = lamps[this.beamOrder[b]] ?? lamps[0]
      const T = this.screenPoint(cam, t.x, t.y, lamp, new Vector3())
      // through its part of the copy and a little past it
      return { lamp, dir: T.clone().sub(lamp).normalize(), length: T.distanceTo(lamp) * FIELD_REACH }
    }))
  }

  setPointer(clientX: number, clientY: number) {
    this.pointer.set((clientX / window.innerWidth) * 2 - 1, -(clientY / window.innerHeight) * 2 + 1)
    this.pointerActive = true
  }

  clearPointer() {
    this.pointerActive = false
  }

  startLoop() {
    const tick = (now: number) => {
      this.raf = requestAnimationFrame(tick)
      try {
        this.frame(now)
      } catch (e) {
        this.fail('frame', e)
      }
    }
    this.raf = requestAnimationFrame(tick)
  }

  private progress() {
    return rawScroll(window.scrollY, this.scrollEnd ?? document.documentElement.scrollHeight, window.innerHeight)
  }

  private frame(now: number) {
    const dtMs = this.last ? now - this.last : 0
    const dt = Math.min(dtMs / 1000, MAX_STEP)
    this.last = now
    this.frameStats.frame(now)

    const w0 = performance.now()
    this.renderer.info.reset()
    if (!this.ready) return // nothing is drawn until the sub and every shader are ready (the poster covers it)
    // the scene's clock (waves, bob, ripples, the sub riding them, the propellers) is held at 0 until the page has shown
    // the canvas and the loading picture is gone (startMotion), however long loading and the first frames took: until
    // then the canvas is that picture's own moment, still; from then on, time runs as it always has
    if (this.moving && !this.start) this.start = now
    this.update(this.frozenAt ?? (this.start ? (now - this.start) / 1000 : 0), dt)
    this.crossingInView()
    if (this.reflecting) this.renderReflection()
    if (this.env.uTraceOn.value > 0.5) this.renderTrace()
    this.renderer.render(this.scene, this.camera)
    if (this.crossP > 0 && this.crossP < 1) this.renderOptics()
    this.frameCb?.(this.lampRead)
    this.work.push(performance.now() - w0)
    if (this.work.length > 120) this.work.shift()
    if (!this.firstFrameDone) this.checkFirstFrame()
  }

  /**
   * The lens crossing this frame (see crossing.ts CROSS): which of the two views are in the picture (only those are
   * traced), and how much of the strip behind the navbar's letters shows the view in the water (the same mask).
   */
  private crossingInView() {
    const p = this.crossP
    this.traceSides.dry = p < 1
    this.traceSides.wet = p > 0
    if (p <= 0 || p >= 1) {
      this.lampRead.topWet = p >= 1 ? 1 : 0
      return
    }
    const t = this.env.uTime.value
    const aspect = window.innerWidth / window.innerHeight
    const [y0, y1] = this.topStrip
    let sum = 0
    let n = 0
    for (let r = 0; r < 3; r++) {
      const v = 1 - (y0 + ((y1 - y0) * r) / 2) / window.innerHeight
      for (let c = 0; c < 24; c++) {
        sum += crossMask((c + 0.5) / 24, v, aspect, t, p)
        n++
      }
    }
    this.lampRead.topWet = sum / n
  }

  /**
   * The optics of the lens crossing over the finished picture: it is copied (before it is shown), then drawn again
   * bent, softened and rippled inside the crossing band only; every pixel outside the band is left as drawn.
   */
  private renderOptics() {
    const r = this.renderer
    r.setRenderTarget(null)
    r.copyFramebufferToTexture(this.frameTex)
    const clear = r.autoClear
    r.autoClear = false
    r.render(this.opticsScene, this.camera)
    r.autoClear = clear
  }

  /**
   * Whether the frame just drawn is the complete scene (see ./firstFrame): drawn after loading, with the sub's parts in
   * the scene and in view where the frame put it, without a GL error on a live context, and read back as a real picture
   * rather than a cleared buffer. Checked on each frame until one is.
   */
  private checkFirstFrame() {
    const gl = this.renderer.getContext()
    const glError = gl.getError()
    const px = new Uint8Array(4)
    const w = gl.drawingBufferWidth
    const h = gl.drawingBufferHeight
    let lit = 0
    for (const [x, y] of FIRST_FRAME_SAMPLES) {
      gl.readPixels(Math.floor(w * x), Math.floor(h * y), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px)
      if (px[0] + px[1] + px[2] > 24) lit++
    }
    const frustum = new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse))
    const complete = frameComplete({
      ready: this.ready,
      subParts: this.subMeshes.filter((m) => m.parent && m.visible).length,
      subInView: this.subMeshes.some((m) => m.visible && frustum.intersectsObject(m)),
      glError,
      contextLost: gl.isContextLost(),
      lit,
    })
    if (!complete) return
    this.firstFrameDone = true
    const cb = this.firstFrame
    // after it has been presented (the page then shows the canvas; the clock waits for startMotion)
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (this.disposed || this.failure) return
      cb?.()
    }))
  }

  /** The surroundings traced through the surface near it (see TRACE_ROWS), for the backdrop to sample. */
  private renderTrace() {
    const r = this.renderer
    for (const [wet, rt] of [[false, this.traceDryRT], [true, this.traceWetRT]] as const) {
      if (!(wet ? this.traceSides.wet : this.traceSides.dry)) continue
      this.traceSide.value = wet ? 1 : 0
      r.setRenderTarget(rt)
      r.render(this.traceScene, this.camera)
    }
    r.setRenderTarget(null)
  }

  /** The sub mirrored in the mean water plane, drawn alone at half resolution for the water to reflect. */
  private renderReflection() {
    const r = this.renderer
    const layers = this.camera.layers.mask
    this.camera.layers.set(1)
    this.world.scale.y = -1
    this.world.updateMatrixWorld(true)
    this.key.position.y *= -1
    this.rim.position.y *= -1
    const sky = this.hemi.color.getHex()
    this.hemi.color.copy(this.hemi.groundColor)
    this.hemi.groundColor.setHex(sky)
    const originals = this.subMeshes.map((m) => m.material)
    for (const m of this.subMeshes) {
      m.material = Array.isArray(m.material) ? m.material.map((x) => this.matte.get(x)!) : this.matte.get(m.material)!
    }
    r.setRenderTarget(this.reflectRT)
    r.setClearColor(0x000000, 0)
    r.render(this.scene, this.camera)
    r.setRenderTarget(null)
    this.subMeshes.forEach((m, i) => { m.material = originals[i] })
    this.hemi.groundColor.copy(this.hemi.color)
    this.hemi.color.setHex(sky)
    this.key.position.y *= -1
    this.rim.position.y *= -1
    this.world.scale.y = 1
    this.world.updateMatrixWorld(true)
    this.camera.layers.mask = layers
  }

  private update(t: number, dt: number) {
    this.time = t
    // 1. the raw scroll is only the target: the visual progress moves toward it every frame, through every value in
    //    between, and everything scroll-driven below is drawn from the visual progress alone (one value, so the stage
    //    path, the sub's place and turn, the camera, the water, the headlights and the copy can never disagree)
    const raw = this.progress()
    if (!this.visual) this.visual = new VisualProgress(raw)
    const vp = this.visual.step(raw, dt)

    // 2. the sub's place and turn and the camera: the stage path's pose at the visual progress
    const view = stageWorld(this.worlds, vp, this.view)
    this.turn.copy(view.q)
    // the headlights (the approved curve) and Stage 4's copy on the visual progress too, so they stay with the sub
    const lamps = lampLevels(vp)
    this.lights = { lens: lamps.lens, beams: lamps.beams, reach: lamps.reach }
    this.lampRead = { rawScroll: raw, visual: vp, lens: lamps.lens, beams: lamps.beams, wet: 0, topWet: 0 }

    // 3. camera: rises and sinks over the origin, pitches a little at the surface
    const cam = this.camera
    cam.position.set(0, view.camY, 0)
    cam.rotation.set(view.pitch, 0, 0)
    if (Math.abs(cam.fov - view.fov) > 1e-4) {
      cam.fov = view.fov
      cam.updateProjectionMatrix()
    }
    cam.updateMatrixWorld()

    // 4. always-on motion: propellers, hover, roll, and a lean into sideways moves
    const spinDt = this.start ? dt : 0 // (held with the clock)
    spinProps(this.props, spinDt, PROP_SPEED)
    this.spin += PROP_SPEED * spinDt
    const h = hover(t)
    const seg = vp * (WATER_STAGES.length - 1)
    const diveBank = (DIVE_BANK * Math.PI) / 180 // Hero → Stage 2 keeps the long body nearly level
    const maxBank = seg < 1 ? diveBank + (MAX_BANK - diveBank) * smoothstep(0.82, 1, seg) : MAX_BANK
    // the lean follows the sub's sideways speed along the path (its slope there times the visual progress's speed)
    const ahead = Math.min(1, vp + 1e-4)
    const behind = Math.max(0, vp - 1e-4)
    const xAhead = stageWorld(this.worlds, ahead, this.near).sub.x
    const sideways = ((xAhead - stageWorld(this.worlds, behind, this.near).sub.x) / (ahead - behind)) * this.visual.velocity
    const bank = Math.max(-maxBank, Math.min(maxBank, -sideways * BANK))
    this.hoverNow = h
    this.bankNow = bank
    this.sub.position.set(view.sub.x + h.x, view.sub.y + h.y, view.sub.z)
    this.hq.setFromEuler(this.he.set(h.roll + bank, 0, h.pitch, 'YZX'))
    this.sub.quaternion.copy(this.turn).multiply(this.hq)
    // at the surface the sub rides a steady gap over the live waves under it (its own bob reduced to a trace),
    // following the crests smoothly both ways; the ride fades out as the dive begins
    const ride = surfaceShare(vp)
    this.rideLift = 0
    if (ride > 0 && this.bottomPoints.length) {
      this.sub.updateMatrixWorld(true)
      const pts = this.bottomPoints.map((p) => p.clone().applyMatrix4(this.sub.matrixWorld))
      const lowest = Math.min(...pts.map((p) => p.y))
      const gapAt = heroGapAt(cam, window.innerHeight)
      this.rideLift = heroLift(pts, lowest, t, oceanHeight, gapAt, h.y, this.worlds[0].sub.y - view.sub.y, ride)
      this.sub.position.y += this.rideLift
    }

    // 5. light, exposure and water by camera depth (continuous through the surface)
    const depth = -this.view.camY
    const d = depthShade(this.view.camY)
    const e = this.env
    e.uTime.value = t
    // the water's reaction to the sub going in, fired once where the hull first meets the moving surface and then run
    // on the clock (see ./splash): every water-aware shader adds it to the one water height, so the surface, the hull's
    // waterline and the traced view agree
    this.sub.updateMatrixWorld(true)
    const entry = this.entry
    const splash = this.splash
    const safeNow = crossingState(this.view.camY).safe
    const waves = (x: number, z: number) => oceanHeight(x, z, t) * safeFactor(Math.hypot(x, z), safeNow)
    const splashIn = { t, dt, vp, speed: this.visual.velocity, sub: this.sub.matrixWorld, height: waves, entry: entry! }
    if (entry && splash && this.splashOn) splash.step(splashIn)
    const es = splash && this.splashOn ? splash.surface : null
    if (es && es.amp[3] > 0.5) {
      e.uEntryFoot.value.fromArray(es.foot)
      e.uEntryHalf.value.fromArray(es.half)
      e.uEntryAmp.value.fromArray(es.amp)
      e.uEntryRingAt.value.fromArray(es.ringAt)
      e.uEntryRing.value.set(es.ring)
      e.uEntryFront.value.fromArray(es.front)
    } else e.uEntryAmp.value.set(0, 0, 0, 0)
    e.uMaxCrest.value = maxCrest(0) + (es ? splash!.reach() : 0)
    if (es && (splash!.foam[0] > 0 || splash!.foam[3] > 0)) {
      e.uSplash.value.fromArray(splash!.foam)
      e.uSplashFoam.value.set(splash!.clusters)
      e.uSplashBoil.value.set(splash!.boils)
    } else e.uSplash.value.set(0, 0, 0, 0)
    // crossing the surface: the camera-safe zone and which side of the water the camera is on follow its height alone
    // (so a camera paused there stays steady while the waves move); the picture crosses from the view in the air to
    // the view in the water by the lens crossing (crossProgress), from the lens's height over the moving surface
    const safe = crossingState(this.view.camY).safe
    const overLens = oceanHeight(0, 0, t) * safeFactor(0, safe) + (es ? entryHeight(0, 0, t, es) : 0)
    const cross = crossingState(this.view.camY, overLens)
    this.wet = cross.wet
    this.lampRead.wet = cross.wet
    e.uSurfVis.value = cross.surfaceVis
    e.uSafe.value = cross.safe
    // the lens crossing: one brief, soft crossing on the camera's height over the surface over the lens
    this.crossP = crossProgress(this.view.camY, overLens)
    e.uCrossY.value = crossLevel(this.crossP)
    e.uCamSide.value = cross.side
    e.uTopW.value = cross.topW // the top fades out before the lens reaches it
    e.uBotW.value = cross.botW // and the underside fades in after it
    e.uHole.value = cross.hole
    // near the surface the surroundings are traced through the moving surface, from just above and just below it
    e.uTraceOn.value = cross.trace
    e.uTraceFar.value = cross.traceFar
    e.uTraceAbove.value = cross.traceAbove
    e.uTraceBelow.value = cross.traceBelow
    // within ±clear the mesh is not drawn at all (it could reach the near plane): the traced view is the whole picture
    this.waterMesh.visible = cross.topW > 0 || cross.botW > 0
    e.uPixelAngle.value = (2 * Math.tan((this.camera.fov * Math.PI) / 360)) / (window.innerHeight * this.dpr)
    e.uCamDepth.value = depth
    e.uSkyLight.value = 1
    // light shafts and caustics near the surface (Stages 2–3), gone in the deep
    e.uShafts.value = smoothstep(0.15, 0.9, depth) * Math.exp(-Math.max(0, depth - 2) / 2.5)
    // Stage 3's broad sunlight shafts behind the sub, on the visual progress alone (exactly 0 outside Stage 3)
    e.uSun.value = this.sunOn ? stage3Sunlight(vp) : 0
    const deep = smoothstep(0.75, 0.97, d) // Stages 4–5
    this.renderer.toneMappingExposure = 0.86 + 0.3 * d
    this.hemi.intensity = 0.45 - 0.25 * d
    this.hemi.color.set('#d6e8f7').lerp(this.c1.set('#5d9bd0'), Math.min(1, d * 2))
    this.hemi.groundColor.set('#1c4868').lerp(this.c1.set('#031026'), d)
    this.key.intensity = 1.6 - 1.2 * Math.sqrt(d)
    this.key.color.set('#fff1e0').lerp(this.c1.set('#9cc4f2'), Math.min(1, d * 2))
    this.rim.intensity = 0.6 + 0.4 * d + 0.9 * deep
    // the Stage 5 visibility light: on its own curve, independent of the headlights
    const s5 = stage5Light(vp)
    this.fill.intensity = 0.25 * (1 - d) + 0.75 * deep
    this.graze.intensity = STAGE5_LIGHT.graze * s5
    this.scene.environmentIntensity = 0.6 - 0.38 * Math.sqrt(d)
    if (this.lens) this.lens.emissiveIntensity = 3 * this.lights.lens
    this.beamMesh.visible = this.lights.beams > 0.001
    this.beams.uniforms.uIntensity.value = BEAM.intensity * this.lights.beams
    // Stage 4's marine snow comes and goes with the headlights (exactly 0 outside Stage 4: not drawn at all)
    this.snow.update(this.snowOn ? snowLevel(vp) : 0, this.dpr)

    // 6. what needs drawing: the reflection only while it shows, i.e. while the sub is clear of the water (it fades out
    //    before the sub reaches the highest crest, so a submerged sub is never drawn a second time)
    const crest = maxCrest(0)
    this.sub.updateMatrixWorld(true)
    this.subTop = -Infinity
    this.subBottom = Infinity
    for (const p of this.extentPoints) {
      const y = this.v1.copy(p).applyMatrix4(this.sub.matrixWorld).y
      this.subTop = Math.max(this.subTop, y)
      this.subBottom = Math.min(this.subBottom, y)
    }
    const gain = 0.2 * smoothstep(0.0, 0.03, this.subBottom - crest)
    this.reflecting = this.view.camY > -0.1 && this.subTop > -crest && gain > 0
    this.water.uniforms.uReflectOn.value = this.reflecting ? 1 : 0
    this.water.uniforms.uReflectGain.value = gain

    // 6b. the entry's droplets and bubbles (see ./splash), moving on the clock
    this.entryAbove = 0
    if (splash && this.splashOn && splash.frame.count > 0) {
      const frame = splash.frame
      this.particles.update(frame)
      // for the checks: any bubble at or above the moving surface (there must never be one)
      for (let i = 0; i < frame.count; i++) {
        const o = i * 4
        if (frame.look[o + 1] < 2.5 && frame.data[o + 1] + frame.data[o + 3] >= splash.heightAt(splashIn, frame.data[o], frame.data[o + 2])) this.entryAbove++
      }
    } else this.particles.hide()

    // 7. headlights ease toward the cursor, within a small range
    let aim = this.pointerActive
    if (aim) {
      cam.getWorldDirection(this.fwd)
      this.v1.set(this.pointer.x, this.pointer.y, 0.5).unproject(cam).sub(cam.position).normalize()
      const along = this.v2.copy(this.sub.position).sub(cam.position).dot(this.fwd) * AIM_DEPTH
      const cos = this.v1.dot(this.fwd)
      if (cos > 1e-3) this.v2.copy(cam.position).addScaledVector(this.v1, along / cos)
      else aim = false
    }
    const rate = 1 - Math.exp(-5 * dt)
    for (const lamp of this.lamps) {
      let goal = { yaw: 0, pitch: 0 }
      if (aim) {
        lamp.node.parent!.getWorldQuaternion(this.hq).multiply(lamp.rest).invert()
        lamp.node.getWorldPosition(this.v1)
        goal = aimAngles(this.v1.subVectors(this.v2, this.v1).applyQuaternion(this.hq), AIM_LIMITS)
      }
      lamp.yaw += (goal.yaw - lamp.yaw) * rate
      lamp.pitch += (goal.pitch - lamp.pitch) * rate
      lamp.node.quaternion.copy(lamp.rest).multiply(this.hq.setFromEuler(this.he.set(0, lamp.yaw, lamp.pitch, 'YZX')))
    }
    // the beams: at rest each runs from its lamp through its part of the Stage 4 copy (the upper, broader one through
    // the label and headline, the lower through the body and CTA): exactly, from the frame alone. The cursor turns
    // both together toward it, in the picture's plane and no further than the lamps' own limit, and they ease back
    // onto the copy once it leaves (only that turn is eased, so without the cursor they never lag the scroll).
    // As they come on their front travels out from the lamps to the copy and past it (the light reaches the words).
    let steerGoal = 0
    const pos = this.beams.uniforms.uLampPos.value as Vector3[]
    const dirs = this.beams.uniforms.uLampDir.value as Vector3[]
    if (this.beamMesh.visible) {
      this.sub.updateMatrixWorld(true)
      const front = this.beams.uniforms.uFront.value as Vector2
      const copyDist = this.beams.uniforms.uCopyDist.value as Vector2
      this.beamOrder.forEach((li, b) => {
        const lamp = this.lamps[li] ?? this.lamps[0]
        pos[b].copy(lamp.lens).applyMatrix4(lamp.node.matrixWorld)
        const t = this.copyTargets?.[b]
        let dist = 1.2
        if (t) {
          const T = this.screenPoint(cam, t.x, t.y, pos[b], this.v1)
          dist = T.distanceTo(pos[b])
          dirs[b].subVectors(T, pos[b]).normalize()
        } else dirs[b].set(1, 0, 0).transformDirection(lamp.node.matrixWorld)
        copyDist.setComponent(b, dist)
        const r = this.lights.reach
        front.setComponent(b, BEAM.reach * dist * r + 1e3 * smoothstep(0.85, 1, r))
      })
      if (this.pointerActive && this.copyTargets) {
        // the cursor and the beams' middle, as angles in the picture's plane (camera space)
        const inv = cam.matrixWorldInverse
        const mid = this.v1.addVectors(pos[0], pos[1]).multiplyScalar(0.5)
        const aim = this.screenPoint(cam, (this.pointer.x + 1) / 2, (1 - this.pointer.y) / 2, mid, this.v2).sub(mid).transformDirection(inv)
        const rest = new Vector3().addVectors(dirs[0], dirs[1]).transformDirection(inv)
        let d = Math.atan2(aim.y, aim.x) - Math.atan2(rest.y, rest.x)
        d = Math.atan2(Math.sin(d), Math.cos(d))
        steerGoal = Math.max(-AIM_LIMITS.yaw, Math.min(AIM_LIMITS.yaw, d))
      }
    }
    this.steer += (steerGoal - this.steer) * rate
    if (this.beamMesh.visible && Math.abs(this.steer) > 1e-6) {
      cam.getWorldDirection(this.fwd)
      for (const d of dirs) d.applyAxisAngle(this.fwd, -this.steer)
    }
  }

  private phase(): WaterPhase {
    const crest = maxCrest(0)
    if (this.view.camY > 0.05 && this.subBottom > crest) return 'above'
    if (this.view.camY < -0.3 && this.subTop < -crest) return 'underwater'
    return 'entry'
  }

  /** Current statistics (for the overlay and automated checks). */
  stats(): WaterStats {
    const r = this.frameStats.report()
    const info = this.renderer.info
    let meshes = 0
    this.sub.traverse((o) => { if ((o as Mesh).isMesh) meshes++ })
    return {
      ...r,
      drawCalls: info.render.calls,
      triangles: info.render.triangles,
      geometries: info.memory.geometries,
      textures: info.memory.textures,
      programs: info.programs?.length ?? 0,
      meshes,
      dpr: this.renderer.getPixelRatio(),
      canvas: [this.canvas.width, this.canvas.height],
      gpu: this.gpu,
      model: this.model,
      progress: this.progress(),
      cpu: percentiles(this.work),
      phase: this.phase(),
      reflection: this.reflecting,
      cameraY: this.view.camY,
    }
  }

  /** Review only: whether the entry's reaction is drawn (on by default). */
  setSplash(on: boolean) {
    this.splashOn = on
  }

  /** Review only: whether Stage 4's marine snow is drawn (on by default). */
  setSnow(on: boolean) {
    this.snowOn = on
  }

  /** Where the Stage 4 copy is at rest (CSS px): its label and headline, and its body and CTA, for the beams to cross. */
  setCopyTargets(t: CopyTargets | null) {
    const w = window.innerWidth
    const h = window.innerHeight
    const mid = (b: CopyTargets['upper']) => new Vector2((b.left + b.right) / 2 / w, (b.top + b.bottom) / 2 / h)
    this.copyTargets = t && t.upper.right > t.upper.left && t.lower.right > t.lower.left ? [mid(t.upper), mid(t.lower)] : null
    this.restBeams()
  }

  /** Review only: whether Stage 3's sunlight is drawn (on by default). */
  setSunlight(on: boolean) {
    this.sunOn = on
  }

  /**
   * Review only: draws one term of the water surface's colour instead of the picture (1 Fresnel weight, 2 reflection,
   * 3 water body / refraction, 4 aerial haze, 5 the whole surface colour; red = its brightness, green 0 marks the
   * surface), 6 which pass draws each pixel (red the water mesh, green the traced view, blue the far backdrop), or 0.
   */
  /** The rows (CSS px from the top of the window) the navbar's letters sit over (see FrameReadout.topWet). */
  setTopStrip(y0: number, y1: number) {
    this.topStrip = [y0, y1]
  }

  setDebugView(mode: number) {
    this.env.uDebugView.value = mode
  }

  /** Review only: holds the scene clock (waves, bob, ripples, bubble wobble) at t seconds, or lets it run again (null). */
  freezeClock(t: number | null) {
    this.frozenAt = t
  }

  /** Review only: the approved path's pose at each visual progress, from this scene's own stage worlds. */
  pathAt(ps: number[]) {
    const w = emptyWorld()
    return ps.map((p) => {
      stageWorld(this.worlds, p, w)
      return [p, w.sub.x, w.sub.y, w.sub.z, w.q.x, w.q.y, w.q.z, w.q.w, w.camY, w.pitch, w.fov]
    })
  }

  /** Review only: this frame's path pose and what was drawn (the sub with its hover and lean, the camera). */
  pose() {
    const v = this.view
    const c = this.camera
    return {
      vp: this.visual?.value ?? 0, time: this.time,
      path: [v.sub.x, v.sub.y, v.sub.z, v.q.x, v.q.y, v.q.z, v.q.w, v.camY, v.pitch, v.fov],
      hover: { ...this.hoverNow }, bank: this.bankNow, ride: this.rideLift,
      sub: [...this.sub.position.toArray(), ...this.sub.quaternion.toArray()],
      camera: [...c.position.toArray(), c.rotation.x, c.rotation.y, c.rotation.z, c.fov],
    }
  }

  /** Per-frame state for automated checks (read-only). */
  probe() {
    const info = this.renderer.info.render
    return {
      x: this.sub.position.x, y: this.sub.position.y, z: this.sub.position.z, spin: this.spin, camY: this.view.camY,
      lampYaw: this.lamps[0]?.yaw ?? 0, progress: this.progress(), phase: this.phase(), calls: info.calls,
      triangles: info.triangles, reflection: this.reflecting, waterTime: this.time, surfaceAtCamera: oceanHeight(0, 0, this.time),
      surfaceAtSub: oceanHeight(this.sub.position.x, this.sub.position.z, this.time),
      exposure: this.renderer.toneMappingExposure, dpr: this.renderer.getPixelRatio(), subTop: this.subTop, subBottom: this.subBottom,
      dprCosts: this.dprCosts, rideLift: this.rideLift, lens: this.lights.lens, beams: this.lights.beams,
      sun: this.env.uSun.value,
      snow: this.snow.mesh.visible ? snowLevel(this.visual?.value ?? 0) * (this.snowOn ? 1 : 0) : 0,
      entry: {
        bubbles: this.splash?.frame.bubbles ?? 0, above: this.entryAbove, wet: this.wet,
        surface: this.env.uEntryAmp.value.w, dip: this.env.uEntryAmp.value.x, foam: this.env.uSplash.value.x,
        ...this.splash?.state, profile: this.entry?.profile ?? null,
      },
      reach: this.lights.reach, steer: this.steer, visualProgress: this.visual?.value ?? 0, visualVelocity: this.visual?.velocity ?? 0, rawScroll: this.lampRead.rawScroll,
    }
  }

  /**
   * Hero clearance on screen, now: for each point of the sub's underside, the screen distance (CSS px) between it and
   * the live water right under it; `gap` is the smallest.
   */
  clearance() {
    const h = window.innerHeight
    const cam = this.camera
    this.sub.updateMatrixWorld(true)
    const row = (v: Vector3) => ((1 - v.project(cam).y) / 2) * h
    let gap = Infinity
    for (const p of this.bottomPoints) {
      this.v1.copy(p).applyMatrix4(this.sub.matrixWorld)
      this.v2.set(this.v1.x, oceanHeight(this.v1.x, this.v1.z, this.time), this.v1.z)
      gap = Math.min(gap, row(this.v2) - row(this.v1))
    }
    return { gap, subLowestY: this.subLowestY() }
  }

  /** The sub's screen margins now (CSS px to each viewport edge), from its silhouette: for checking the framing. */
  framing() {
    const w = window.innerWidth
    const h = window.innerHeight
    this.sub.updateMatrixWorld(true)
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity
    for (const p of this.points) {
      this.v1.copy(p).applyMatrix4(this.sub.matrixWorld).project(this.camera)
      const col = ((this.v1.x + 1) / 2) * w
      const row = ((1 - this.v1.y) / 2) * h
      x0 = Math.min(x0, col); x1 = Math.max(x1, col); y0 = Math.min(y0, row); y1 = Math.max(y1, row)
    }
    return { left: x0, right: w - x1, top: y0, bottom: h - y1 }
  }

  /** World height of the sub's lowest point, m. */
  private subLowestY() {
    let y = Infinity
    for (const p of this.points) y = Math.min(y, this.v1.copy(p).applyMatrix4(this.sub.matrixWorld).y)
    return y
  }

  dispose() {
    this.disposed = true
    cancelAnimationFrame(this.raf)
    this.canvas.removeEventListener('webglcontextlost', this.onContextLost)
    const geometries = new Set<BufferGeometry>()
    const materials = new Set<Material>()
    this.scene.traverse((o) => {
      const m = o as Mesh
      if (!m.isMesh) return
      geometries.add(m.geometry)
      for (const mat of Array.isArray(m.material) ? m.material : [m.material]) materials.add(mat)
    })
    for (const g of geometries) g.dispose()
    for (const m of materials) m.dispose()
    for (const m of this.matte.values()) m.dispose()
    this.reflectRT.dispose()
    this.frameTex.dispose()
    this.optics.dispose()
    this.traceDryRT.dispose()
    this.traceWetRT.dispose()
    this.traceScene.traverse((o) => { const m = o as Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as Material).dispose() } })
    this.envTexture.dispose()
    this.renderer.dispose()
  }
}

/**
 * A matte copy of a finish for the reflection pass (which mirrors the sub below the water): it draws only what is
 * above the water, and its alpha fades with height above the surface, so the reflection fades with distance.
 */
function matteFor(src: MeshStandardMaterial) {
  const m = new MeshLambertMaterial({ color: src.color.clone().multiplyScalar(src.metalness > 0.5 ? 1.15 : 1), name: `${src.name}-reflection` })
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = 'varying vec3 vWaterWorld;\n' + shader.vertexShader.replace(
      '#include <project_vertex>', '#include <project_vertex>\nvWaterWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;',
    )
    shader.fragmentShader = 'varying vec3 vWaterWorld;\n' + shader.fragmentShader
      .replace('void main() {', 'void main() {\n  if (vWaterWorld.y > 0.0) discard;')
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\n  gl_FragColor.a *= exp(-10.0 * max(-vWaterWorld.y, 0.0));')
  }
  m.customProgramCacheKey = () => 'realtime-water-reflection-v3'
  return m
}

function smoothstep(e0: number, e1: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)))
  return t * t * (3 - 2 * t)
}

function percentiles(xs: number[]) {
  if (!xs.length) return { p50: 0, p95: 0 }
  const s = [...xs].sort((a, b) => a - b)
  return { p50: s[Math.floor(s.length / 2)], p95: s[Math.min(s.length - 1, Math.floor(s.length * 0.95))] }
}

/** Up to ~120 vertices per mesh, in the model's own space: its real silhouette. */
function silhouette(root: Object3D) {
  root.updateMatrixWorld(true)
  const out: Vector3[] = []
  root.traverse((o) => {
    const pos = (o as Mesh).isMesh ? (o as Mesh).geometry.getAttribute('position') : undefined
    if (!pos) return
    const step = Math.max(1, Math.floor(pos.count / 120))
    for (let i = 0; i < pos.count; i += step) out.push(new Vector3().fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld))
  })
  return out
}
