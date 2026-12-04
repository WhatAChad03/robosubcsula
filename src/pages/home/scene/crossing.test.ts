// @vitest-environment node
import { NodeIO } from '@gltf-transform/core'
import { Matrix4, PerspectiveCamera, Vector3 } from 'three'
import { beforeAll, describe, expect, it } from 'vitest'
import { WAILORD_URL } from '../../../wailord/wailord'
import { cameraWetness, CROSS, CROSS_GLSL, crossMask, crossProgress, CROSSING, crossingState, safeFactor, surfaceVisibility, TRACE, TRACE_GLSL, traceSurface } from './crossing'
import { CROSSING_RATE, emptyWorld, stageWorld, stageWorlds } from './dive'
import { maxCrest, oceanHeight } from './ocean'
import { BACKDROP_SHADER, CROSS_OPTICS_SHADER, ENV_FUNCS_GLSL, SUB_GLINT_MAX, SUB_PATCH, TRACE_VIEW_SHADER, WATER_SHADER } from './shaders'

let points: Vector3[] = []
beforeAll(async () => {
  const doc = await new NodeIO().read(`public${WAILORD_URL}`)
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh()
    if (!mesh) continue
    const m = new Matrix4().fromArray(node.getWorldMatrix())
    for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute('POSITION')!
      const step = Math.max(1, Math.floor(pos.getCount() / 120))
      const e: number[] = []
      for (let i = 0; i < pos.getCount(); i += step) points.push(new Vector3(...(pos.getElement(i, e) as [number, number, number])).applyMatrix4(m))
    }
  }
})

/** The water's height at world xz for a camera at height camY (the camera always sits over the origin). */
const waterAt = (x: number, z: number, t: number, camY: number) => oceanHeight(x, z, t) * safeFactor(Math.hypot(x, z), crossingState(camY).safe)

describe('the camera crossing the water surface', () => {
  it('leaves the Hero and the deep stages looking exactly as they did', () => {
    for (const y of [0.13, 0.15, 0.4]) {
      expect(crossingState(y)).toMatchObject({ safe: 0, camAir: 1, side: 1, topW: 1, botW: 0, hole: 0, trace: 0 })
    }
    for (const y of [-0.13, -0.5, -1.7, -20]) {
      expect(crossingState(y)).toMatchObject({ safe: 0, camAir: 0, side: 0, topW: 0, botW: 1, hole: 0, trace: 0 })
    }
    // the Hero's camera (0.15 m) is dry whatever the waves under it do; Stage 2's (−1.7 m) fully under
    for (let h = -maxCrest(0); h <= maxCrest(0); h += 0.002) {
      expect(crossingState(0.15, h)).toMatchObject({ wet: 0, camAir: 1, traceAir: 1 })
      expect(crossingState(-1.7, h)).toMatchObject({ wet: 1, camAir: 0, traceAir: 0 })
    }
  })

  it('wets the lens gradually: one wetness from its signed distance to the moving surface blends the whole picture', () => {
    // half wet exactly at the surface, dry above and wet below a narrow band around it, smooth in between
    expect(cameraWetness(0, 0)).toBeCloseTo(0.5, 12)
    expect(cameraWetness(0.02, 0.02)).toBeCloseTo(0.5, 12) // the distance is to the surface over the lens, not to y = 0
    expect(cameraWetness(CROSSING.wet, 0)).toBe(0)
    expect(cameraWetness(-CROSSING.wet, 0)).toBe(1)
    for (let d = -0.2; d < 0.2; d += 0.001) expect(Math.abs(cameraWetness(d + 0.001, 0) - cameraWetness(d, 0))).toBeLessThan(0.008)
    // everything that tells above from below follows it: the sub's water treatment and the traced view
    for (let y = -0.2; y <= 0.2; y += 0.003) {
      const s = crossingState(y)
      expect(s.camAir).toBeCloseTo(1 - s.wet, 12)
      expect(s.traceAir).toBeCloseTo(1 - s.wet, 12)
    }
    // the band lies inside the stretch where the surroundings are traced (so its far ends are the far views exactly)
    expect(CROSSING.wet).toBeGreaterThanOrEqual(CROSSING.safeFrom)
    expect(CROSSING.wet + maxCrest(0)).toBeLessThan(0.15)
  })

  it('fades the surface (its reflection and its solid look) by the same wetness as the lens nears it, never a pale sheet', () => {
    // fully there at the Hero and at Stage 2, gone with the lens at the surface, smooth and on the wetness alone
    expect(surfaceVisibility(0)).toBe(1)
    expect(surfaceVisibility(1)).toBe(1)
    expect(surfaceVisibility(0.5)).toBe(0)
    for (let w = 0; w < 1; w += 0.001) expect(Math.abs(surfaceVisibility(w + 0.001) - surfaceVisibility(w))).toBeLessThan(0.0056)
    for (let y = -0.2; y <= 0.2; y += 0.002) {
      const s = crossingState(y)
      expect(s.surfaceVis).toBeCloseTo(surfaceVisibility(s.wet), 12)
    }
    // it is well on its way out while the camera is still several centimetres above the water
    expect(crossingState(0.03).surfaceVis).toBeLessThan(0.4)
    expect(crossingState(-0.03).surfaceVis).toBeLessThan(0.4)
    // its underside fades by it (the view in the water); the view in the air is the physically correct surface,
    // shown only on the air side of the crossing (crossWet), so it is never faded into a pale sheet
    const above = ENV_FUNCS_GLSL.slice(ENV_FUNCS_GLSL.indexOf('vec3 surfaceAbove'), ENV_FUNCS_GLSL.indexOf('vec3 surfaceBelow'))
    expect(above).not.toContain('uSurfVis')
    expect(ENV_FUNCS_GLSL).toMatch(/vec3 surfaceBelow[\s\S]*uSurfVis/)
  })

  it('shades the water mesh wherever it is drawn: the same "surface showing" test in the scene and in every shader', () => {
    // the mesh is drawn while topW or botW is above 0 (waterScene); its faces must be shaded for any such value, or a
    // frame with a tiny weight draws them black
    expect(WATER_SHADER.fragmentShader).toContain('uCamSide > 0.5 && uTopW > 0.0)')
    expect(WATER_SHADER.fragmentShader).toContain('uCamSide < 0.5 && uBotW > 0.0)')
    expect(WATER_SHADER.fragmentShader).not.toMatch(/u(Top|Bot)W > 0\.0*[1-9]/)
    expect(ENV_FUNCS_GLSL).not.toMatch(/u(Top|Bot)W > 0\.0*[1-9]/)
  })

  it('crosses the surface in one brief, soft lens crossing: about 150–300 ms at the measured scroll speeds', () => {
    // measured through the surface: 0.33 m/s for a slow (10 s) Hero → Stage 2 scroll, 0.53 m/s at the fastest the
    // visual progress may pass it (CROSSING_RATE)
    expect((2 * CROSS.band) / 0.33).toBeLessThanOrEqual(0.3)
    expect((2 * CROSS.band) / 0.53).toBeGreaterThanOrEqual(0.15)
    // outside it the picture is wholly the view in the air or wholly the view in the water
    expect(crossProgress(CROSS.band + 1e-6, 0)).toBe(0)
    expect(crossProgress(-CROSS.band - 1e-6, 0)).toBe(1)
    let prev = -1
    for (let y = 0.06; y >= -0.06; y -= 0.0005) {
      const p = crossProgress(y, 0)
      expect(p).toBeGreaterThanOrEqual(prev) // only ever further into the water as the camera goes down
      prev = p
    }
    for (const t of [0, 3.7, 19.2]) {
      for (let u = 0; u <= 1; u += 0.05) {
        for (let v = 0; v <= 1; v += 0.05) {
          expect(crossMask(u, v, 1.6, t, 0)).toBe(0)
          expect(crossMask(u, v, 1.6, t, 1)).toBe(1)
        }
      }
    }
  })

  it('blends the two views across a broad, wavy, feathered band, never along one hard line', () => {
    // half way: a wide translucent stretch of the picture is part air and part water, everywhere across it
    for (let u = 0; u <= 1; u += 0.1) {
      let mixed = 0
      for (let v = 0; v <= 1; v += 0.01) {
        const m = crossMask(u, v, 1.6, 7, 0.5)
        if (m > 0.05 && m < 0.95) mixed++
      }
      expect(mixed).toBeGreaterThanOrEqual(30) // at least 30% of the height
    }
    // the water side is below (the lens dips into it from the bottom), and the band is never level
    expect(crossMask(0.5, 0.05, 1.6, 7, 0.5)).toBeGreaterThan(crossMask(0.5, 0.95, 1.6, 7, 0.5))
    const at = (u: number) => { let v = 0; while (crossMask(u, v, 1.6, 7, 0.5) > 0.5) v += 0.001; return v }
    const heights = [0.1, 0.3, 0.5, 0.7, 0.9].map(at)
    expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(0.02)
  })

  it('applies the one crossing mask to the whole picture, the sub included, and draws no lens waterline', () => {
    const main = (src: string) => src.slice(src.lastIndexOf('void main()'))
    // one definition, the same numbers as crossMask
    expect(ENV_FUNCS_GLSL).toContain(CROSS_GLSL)
    expect(CROSS_GLSL).toMatch(/float crossWet\(vec2 frag\)/)
    // the backdrop and the water show the view in the water by it, the sub takes its water treatment by it
    expect(main(BACKDROP_SHADER.fragmentShader)).toContain('crossWet(gl_FragCoord.xy)')
    expect(main(WATER_SHADER.fragmentShader)).toContain('crossWet(gl_FragCoord.xy)')
    expect(SUB_PATCH.fragmentMain).toContain('crossWet(gl_FragCoord.xy)')
    expect(SUB_PATCH.fragmentMain).not.toContain('uCamAir')
    // the optics (refraction, blur, a little brightness) only inside the band, on the finished picture
    expect(main(CROSS_OPTICS_SHADER.fragmentShader)).toMatch(/crossWet\(gl_FragCoord.xy\)[\s\S]*discard/)
    // no hard waterline, no meniscus line
    expect(ENV_FUNCS_GLSL).not.toMatch(/lensGap|lensWet/)
    expect(SUB_PATCH.fragmentMain).not.toMatch(/lensGap|lensWet/)
  })

  for (const [w, h] of [[1440, 900], [1920, 1080]]) {
    it(`at ${w}×${h} never changes the wetness by much in one frame, even at the fastest the dive passes the surface`, () => {
      const worlds = stageWorlds(points, w, h)
      // the fastest the visual progress may pass the surface (CROSSING_RATE), at 60 frames a second
      let prev = cameraWetness(stageWorld(worlds, 0.09, emptyWorld()).camY, 0)
      let biggest = 0
      let from = 0
      let to = 0
      for (let f = 1; f < 600; f++) {
        const p = 0.09 + (CROSSING_RATE * f) / 60
        const wet = cameraWetness(stageWorld(worlds, p, emptyWorld()).camY, 0)
        biggest = Math.max(biggest, wet - prev)
        if (!from && wet > 0.02) from = f
        if (!to && wet > 0.98) to = f
        prev = wet
      }
      expect(biggest).toBeLessThan(0.08)
      expect((to - from) / 60).toBeGreaterThan(0.3)
    })
  }

  it('depends on the camera height alone and changes continuously (steady while paused, no pops)', () => {
    let prev = crossingState(-0.2)
    for (let y = -0.2; y <= 0.2; y += 0.0001) {
      const s = crossingState(y)
      for (const k of ['safe', 'wet', 'camAir', 'topW', 'botW', 'traceAir', 'traceFar', 'traceAbove', 'traceBelow'] as const) {
        expect(Math.abs(s[k] - prev[k]), `${k} at ${y}`).toBeLessThan(0.01)
      }
      if (s.side !== prev.side) expect(s.topW + s.botW).toBe(0) // the side flips only where the surface is fully faded
      // the traced surroundings switch on and off only where the mesh is drawn and covers what they would show
      if (s.trace !== prev.trace) expect(Math.max(s.topW, s.botW)).toBe(1)
      // the mesh is drawn (topW or botW above 0) exactly outside the thin band where the traced view is the picture
      expect(s.topW + s.botW > 0).toBe(Math.abs(y) > CROSSING.clear)
      prev = s
    }
    // the clear zone around the lens only exists while the surface is fully faded, so it can never be seen appearing
    for (let y = -0.2; y <= 0.2; y += 0.0005) {
      const s = crossingState(y)
      if (s.hole > 0) expect(s.topW + s.botW).toBe(0)
    }
  })

  it('traces the surroundings through the moving surface near it, from just above and just below, blended', () => {
    for (let y = -0.2; y <= 0.2; y += 0.0005) {
      const s = crossingState(y)
      if (s.trace) expect(s.safe).toBe(1) // the tracer's exact flat solve needs the settled zone
      expect(s.traceAbove).toBeGreaterThan(0)
      expect(s.traceBelow).toBeLessThan(0)
      // the view from the other side of the surface hands over to its far view before the tracing stops
      if (Math.abs(y) >= CROSSING.safeFrom - 1e-9) expect(s.traceFar).toBe(1)
      if (Math.abs(y) < 0.04) expect(s.traceFar).toBe(0)
    }
    expect(crossingState(0).traceAir).toBeCloseTo(0.5, 12)
  })

  for (const [w, h] of [[1440, 900], [1920, 1080]]) {
    it(`at ${w}×${h} never lets the surface cut the camera's near clipping plane, along the approved path, whatever the waves`, () => {
      const worlds = stageWorlds(points, w, h)
      let checked = 0
      for (let p = 0.085; p <= 0.125; p += 0.00025) {
        const view = stageWorld(worlds, p, emptyWorld())
        const cross = crossingState(view.camY)
        const cam = new PerspectiveCamera(view.fov, w / h, 0.02, 1200)
        cam.position.set(0, view.camY, 0)
        cam.rotation.set(view.pitch, 0, 0)
        cam.updateMatrixWorld(true)
        // the near plane's rectangle, sampled
        const near: Vector3[] = []
        for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) near.push(new Vector3(-1 + i / 4, -1 + j / 4, -1).unproject(cam))
        for (let t = 0; t < 12; t += 0.37) {
          const sides = near
            .filter((q) => Math.hypot(q.x, q.z) >= cross.hole) // the surface is not drawn inside the clear zone
            .map((q) => Math.sign(q.y - waterAt(q.x, q.z, t, view.camY)))
          expect(new Set(sides).size, `p ${p.toFixed(5)} camY ${view.camY.toFixed(4)} t ${t.toFixed(2)}`).toBeLessThanOrEqual(1)
          checked++
        }
      }
      expect(checked).toBeGreaterThan(1000)
    })
  }

  for (const [w, h] of [[1440, 900], [1920, 1080]]) {
    it(`at ${w}×${h} keeps every nearby wave well clear of the sub on screen: no foreground wall`, () => {
      // how far any surface near the camera (mesh or traced) reaches past the camera's eye level, as screen pixels, and
      // how far below the horizon the sub's top is, along the approved crossing
      const worlds = stageWorlds(points, w, h)
      const onePixel = (2 * Math.tan((24 * Math.PI) / 360)) / h
      let worst = 0
      let gap = Infinity
      for (let p = 0.085; p <= 0.125; p += 0.0005) {
        const view = stageWorld(worlds, p, emptyWorld())
        if (Math.abs(view.camY) > 0.13) continue
        const cam = new PerspectiveCamera(view.fov, w / h, 0.02, 1200)
        cam.position.set(0, view.camY, 0)
        cam.rotation.set(view.pitch, 0, 0)
        cam.updateMatrixWorld(true)
        const horizon = ((1 - new Vector3(0, view.camY, -1000).project(cam).y) / 2) * h
        const m = new Matrix4().compose(view.sub, view.q, new Vector3(1, 1, 1))
        for (const q of points) gap = Math.min(gap, ((1 - q.clone().applyMatrix4(m).project(cam).y) / 2) * h - horizon)
        for (let t = 0; t < 12; t += 0.37) {
          for (let r = 0.1; r <= 2.5; r += 0.05) {
            for (let a = -1.2; a <= 1.2; a += 0.15) {
              const hgt = waterAt(r * Math.sin(a), -r * Math.cos(a), t, view.camY)
              const past = view.camY > 0 ? hgt - view.camY : view.camY - hgt
              worst = Math.max(worst, Math.atan2(past, r) / onePixel)
            }
          }
        }
      }
      console.log(`${w}×${h}: nearby waves reach ${worst.toFixed(1)} px past eye level; the sub's top stays ${gap.toFixed(1)} px below the horizon`)
      expect(gap).toBeGreaterThan(120)
      expect(worst).toBeLessThan(0.5 * gap) // a gently moving edge near the horizon, never anywhere near the sub
    }, 60000)
  }

  for (const [w, h] of [[1440, 900], [1920, 1080]]) {
    it(`at ${w}×${h} draws the air/water boundary where the sightlines really leave the moving surface: irregular, moving`, () => {
      const worlds = stageWorlds(points, w, h)
      // the approved camera just under the surface (camera y −0.01 m) and just above it (+0.03 m)
      const at = (y: number) => {
        for (let p = 0.09; p < 0.12; p += 0.00002) { const v = stageWorld(worlds, p, emptyWorld()); if (v.camY <= y) return v }
        throw new Error('not found')
      }
      for (const [camY, side] of [[-0.01, -1], [0.03, 1]] as const) {
        const view = at(camY)
        const cross = crossingState(view.camY)
        expect(cross.trace).toBe(1)
        const cam = new PerspectiveCamera(view.fov, w / h, 0.02, 1200)
        cam.position.set(0, side > 0 ? cross.traceAbove : cross.traceBelow, 0)
        cam.rotation.set(view.pitch, 0, 0)
        cam.updateMatrixWorld(true)
        const boundary = (t: number) => {
          const rows: number[] = []
          for (let col = 0; col <= w; col += 16) {
            // scanning down from the top: the last row whose sightline leaves the camera's side of the water
            let last = -1
            for (let row = 0; row < h * 0.6; row++) {
              const d = new Vector3((col / w) * 2 - 1, 1 - (row / h) * 2, 0.5).unproject(cam).sub(cam.position).normalize()
              const ro = cam.position
              const hit = traceSurface([ro.x, ro.y, ro.z], [d.x, d.y, d.z], side, (x, z) => waterAt(x, z, t, view.camY), maxCrest(0))
              // from below the sky shows where the sightline leaves the water; from above the sky shows where it misses it
              if ((side < 0) === hit >= 0) last = row
              if (hit >= 0) {
                // an exact crossing: on the surface, and still on the camera's side just before it
                const p = ro.clone().addScaledVector(d, hit)
                expect(Math.abs(p.y - waterAt(p.x, p.z, t, view.camY))).toBeLessThan(0.002)
                const q = ro.clone().addScaledVector(d, hit * 0.97)
                expect(side * (q.y - waterAt(q.x, q.z, t, view.camY))).toBeGreaterThan(-0.002)
              }
            }
            rows.push(last)
          }
          return rows
        }
        const b0 = boundary(3.1)
        const b1 = boundary(4.3)
        // not a straight full-width line: it rises and falls along the width, following the waves (seen from above,
        // the far horizon is the distant crests' outline, a few pixels high)
        console.log(`${w}×${h} camera y ${camY}: boundary rows ${Math.min(...b0)}–${Math.max(...b0)}, moves up to ${Math.max(...b0.map((r, i) => Math.abs(r - b1[i])))} px`)
        expect(Math.max(...b0) - Math.min(...b0), `camera y ${camY}`).toBeGreaterThanOrEqual(side < 0 ? 6 : 4)
        // and it moves with them
        expect(Math.max(...b0.map((r, i) => Math.abs(r - b1[i]))), `camera y ${camY}`).toBeGreaterThanOrEqual(3)
      }
    }, 60000)
  }

  it('finds the first crossing even where a sightline only grazes a crest between samples (no stepped edge)', () => {
    // a brute-force reference: the first crossing along a fine, even walk that goes at least `past` m past the surface
    // (0.5 mm is under half a pixel at these distances: a crest the sightline merely touches is not an edge)
    const ref = (ro: [number, number, number], d: [number, number, number], side: number, hgt: (x: number, z: number) => number, past = 0) => {
      for (let t = 0.001; t < TRACE.far; t += 0.002) if (side * (ro[1] + d[1] * t - hgt(ro[0] + d[0] * t, ro[2] + d[2] * t)) < -past) return t
      return -1
    }
    let missed = 0
    let n = 0
    for (const [y, side] of [[0.003, 1], [-0.003, -1], [-0.009, -1]] as const) {
      for (let k = 0; k < 400; k++) {
        const t = 3.1 + (k % 7) * 0.9
        const hgt = (x: number, z: number) => waterAt(x, z, t, y)
        const az = -0.35 + (0.7 * k) / 400
        const el = side * (-0.004 + (0.012 * ((k * 37) % 400)) / 400) // sightlines within a few tenths of a degree of level
        const d: [number, number, number] = [Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)]
        const a = traceSurface([0, y, 0], d, side, hgt, maxCrest(0))
        const first = ref([0, y, 0], d, side, hgt)
        const b = ref([0, y, 0], d, side, hgt, 0.0005)
        if (b < 0 || b > TRACE.far - 0.05) continue
        n++
        // never a crossing before the real first one, and never past the first one that shows
        if (a < first - 0.05 || a < 0 || a > b + 0.05) missed++
      }
    }
    expect(n).toBeGreaterThan(200)
    expect(missed / n).toBeLessThan(0.01)
  }, 60000)

  it('uses one wave height for the visible surface, the traced view, the sub, and the above/below classification', () => {
    expect(ENV_FUNCS_GLSL).toContain('float waterHeight(vec2 xz) { return oceanHeight(xz, uTime) * safeZone(length(xz)) + entryHeight(xz); }')
    expect(WATER_SHADER.vertexShader).toContain('oceanOffset(p, uTime) * safe')
    expect(SUB_PATCH.fragmentMain).toContain('waterHeight(vWaterWorld.xz)')
    expect(SUB_PATCH.fragmentMain).not.toContain('oceanHeight(')
    expect(TRACE_GLSL).toContain('waterHeight(')
    expect(TRACE_GLSL).not.toContain('oceanHeight(')
    expect(maxCrest(0)).toBeLessThan(CROSSING.safeFrom) // the waves settle before any crest could reach the camera
  })

  it('never splits the sky and the water along a fixed screen line, and draws nothing see-through over the sub', () => {
    for (const src of [BACKDROP_SHADER.fragmentShader, WATER_SHADER.fragmentShader, TRACE_VIEW_SHADER.fragmentShader]) {
      expect(src).not.toMatch(/lensInAir|atmosphere\(|waterlineGlow|uAirUp|uAirDown/)
    }
    // near the surface the backdrop shows the views traced through the surface, elsewhere the far surroundings, put
    // together by the soft crossing mask (never a fixed line)
    expect(TRACE_VIEW_SHADER.fragmentShader).toContain('gl_FragColor = vec4(surroundingsSide(dir, uTraceWetSide > 0.5), 1.0);')
    expect(BACKDROP_SHADER.fragmentShader).toContain('uTraceOn > 0.5 ? texture2D(uTracedDry')
    expect(BACKDROP_SHADER.fragmentShader).toContain('uTraceOn > 0.5 ? texture2D(uTracedWet')
    expect(WATER_SHADER.fragmentShader).not.toMatch(/uOverSub|aAbove|aBelow/)
    // the sub's own glint of the sky over its submerged part is capped: it never becomes a veil
    expect(SUB_GLINT_MAX).toBeLessThanOrEqual(0.2)
    expect(SUB_PATCH.fragmentMain).toContain('SUB_GLINT_MAX')
  })

  it('defines every shared function in each shader before it is used (GLSL has no forward references)', () => {
    const shared = ['oceanOffset', 'oceanNormal', 'oceanHeight', 'safeZone', 'waterHeight', 'skyColor', 'waterColor', 'shafts',
      'underwaterView', 'waterPath', 'dither', 'vnoise', 'hash12', 'ripples', 'traceGap', 'traceRefine', 'traceSurface', 'surfaceFresnel', 'skyReflection',
      'surfaceAbove', 'surfaceBelow', 'tracedView', 'farDry', 'surroundingsSide', 'crossWet']
    const sources: Record<string, string> = {
      backdrop: BACKDROP_SHADER.fragmentShader,
      trace: TRACE_VIEW_SHADER.fragmentShader,
      'water vertex': WATER_SHADER.vertexShader,
      'water fragment': WATER_SHADER.fragmentShader,
      sub: SUB_PATCH.vertexDecl + SUB_PATCH.vertexMain + SUB_PATCH.fragmentDecl + SUB_PATCH.fragmentMain,
    }
    for (const [name, src] of Object.entries(sources)) {
      for (const fn of shared) {
        const use = src.search(new RegExp(`(?<![\\w.])${fn}\\((?![^)]*\\)\\s*\\{)`)) // a call, not the definition
        if (use < 0) continue
        const def = src.search(new RegExp(`(?:float|vec2|vec3|vec4) ${fn}\\(`))
        expect(def, `${name}: ${fn}`).toBeGreaterThanOrEqual(0)
        expect(def, `${name}: ${fn} defined after its first use`).toBeLessThan(use)
      }
    }
  })
})
