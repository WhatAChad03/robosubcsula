// @vitest-environment node
import { NodeIO } from '@gltf-transform/core'
import { Euler, Matrix4, PerspectiveCamera, Quaternion, Vector3 } from 'three'
import { beforeAll, describe, expect, it } from 'vitest'
import { WAILORD_URL } from '../../../wailord/wailord'
import { emptyWorld, HOVER_BOUND, stageWorld, stageWorlds, type StageWorld } from './dive'
import { VisualProgress } from './visualProgress'

/**
 * Hero → Stage 2 framing, judged on the model's real silhouette (sampled as the scene samples it), since that is what
 * is placed on screen and what the viewer sees grow or shrink.
 */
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

const D = 180 / Math.PI

function onScreen(t: StageWorld, w: number, h: number) {
  const cam = new PerspectiveCamera(t.fov, w / h, 0.02, 1000)
  cam.position.set(0, t.camY, 0)
  cam.rotation.set(t.pitch, 0, 0)
  cam.updateMatrixWorld(true)
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity
  const v = new Vector3()
  for (const p of points) {
    v.copy(p).applyQuaternion(t.q).add(t.sub).project(cam)
    const col = ((v.x + 1) / 2) * w
    const row = ((1 - v.y) / 2) * h
    x0 = Math.min(x0, col); x1 = Math.max(x1, col); y0 = Math.min(y0, row); y1 = Math.max(y1, row)
  }
  const nose = new Vector3(1, 0, 0).applyQuaternion(t.q)
  const ray = t.sub.clone().sub(new Vector3(0, t.camY, 0))
  return {
    width: x1 - x0, area: (x1 - x0) * (y1 - y0), margin: Math.min(x0, w - x1, y0, h - y1), centreX: (x0 + x1) / 2 / w,
    right: w - x1, bottom: h - y1,
    dist: ray.length(), axis: Math.acos(Math.abs(nose.dot(ray.normalize()))) * D,
  }
}

describe('Hero → Stage 2 framing (the real silhouette)', () => {
  for (const [w, h] of [[1440, 900], [1920, 1080]]) {
    const along = (from: number) => {
      const worlds = stageWorlds(points, w, h)
      const out: (ReturnType<typeof onScreen> & { u: number; pitch: number; camY: number })[] = []
      for (let u = 0; u <= 1.0001; u += 0.005) {
        const t = stageWorld(worlds, (from + u) / 4, emptyWorld())
        out.push({ ...onScreen(t, w, h), u, pitch: t.pitch * D, camY: t.camY })
      }
      return out
    }

    it(`at ${w}×${h} keeps the sub's size on screen steady: never more than 5% over the larger end's`, () => {
      const path = along(0)
      const [a, b] = [path[0], path.at(-1)!]
      for (const s of path) {
        expect(s.area).toBeLessThanOrEqual(Math.max(a.area, b.area) * 1.05)
        expect(s.width).toBeLessThanOrEqual(Math.max(a.width, b.width) * 1.05)
      }
    })

    it(`at ${w}×${h} never moves the camera in on the sub: the water entry changes the surroundings, not the distance`, () => {
      const path = along(0)
      const [a, b] = [path[0], path.at(-1)!]
      for (const s of path) {
        expect(s.dist).toBeGreaterThanOrEqual(b.dist - 1e-9) // never closer than Stage 2 frames it
        expect(s.dist).toBeLessThanOrEqual(a.dist * 1.04) // at most a slight ease back
        if (s.camY > 0.1) expect(s.dist).toBeGreaterThanOrEqual(a.dist * 0.97) // while going in: as far as the Hero's
      }
    })

    it(`at ${w}×${h} travels through the centre of the screen, fully on screen`, () => {
      const path = along(0)
      expect(path.some((s) => Math.abs(s.centreX - 0.5) < 0.05)).toBe(true)
      for (const s of path) expect(s.margin).toBeGreaterThan(20)
    })

    it(`at ${w}×${h} keeps a three-quarter view: no view from high above, no more end-on than Stage 2 → 3's turn`, () => {
      const path = along(0)
      for (const s of path) {
        expect(s.pitch).toBeGreaterThan(-11) // the camera looks down a little at most
        expect(s.pitch).toBeLessThan(1)
      }
      const reference = Math.min(...along(1).map((s) => s.axis))
      expect(Math.min(...path.map((s) => s.axis))).toBeGreaterThan(0.85 * reference)
    })
  }
})

describe('Stage 4 → 5 framing (the real silhouette)', () => {
  for (const [w, h] of [[1440, 900], [1920, 1080]]) {
    it(`at ${w}×${h} keeps the whole sub ≥ 2vw from the right and bottom edges and on screen, hover included`, () => {
      const worlds = stageWorlds(points, w, h)
      const hq = new Quaternion()
      const e = new Euler()
      let right = Infinity
      let bottom = Infinity
      let any = Infinity
      for (let u = 0; u <= 1.0001; u += 0.01) {
        const t = stageWorld(worlds, 0.75 + u / 4, emptyWorld())
        for (const dy of [-HOVER_BOUND.y, HOVER_BOUND.y]) {
          for (const roll of [-HOVER_BOUND.roll, HOVER_BOUND.roll]) {
            for (const pitch of [-HOVER_BOUND.pitch, HOVER_BOUND.pitch]) {
              const q = t.q.clone().multiply(hq.setFromEuler(e.set(roll, 0, pitch, 'YZX')))
              const s = onScreen({ ...t, q, sub: t.sub.clone().add(new Vector3(0, dy, 0)) }, w, h)
              right = Math.min(right, s.right)
              bottom = Math.min(bottom, s.bottom)
              any = Math.min(any, s.margin)
            }
          }
        }
      }
      console.log(`${w}×${h} Stage 4 → 5, hover included: right ${right.toFixed(1)} px, bottom ${bottom.toFixed(1)} px, any edge ${any.toFixed(1)} px`)
      expect(right).toBeGreaterThan(0.02 * w)
      expect(bottom).toBeGreaterThan(0.02 * w)
      expect(any).toBeGreaterThan(0)
    })
  }
})

describe('Stage 5 against IMG_7221 (the real silhouette)', () => {
  for (const [w, h] of [[1440, 900], [1920, 1080]]) {
    it(`at ${w}×${h} sits where the reference has it and at its size, fully on screen, clear of the text on the left`, () => {
      const t = stageWorlds(points, w, h)[4]
      const cam = new PerspectiveCamera(t.fov, w / h, 0.02, 1000)
      cam.position.set(0, t.camY, 0)
      cam.rotation.set(t.pitch, 0, 0)
      cam.updateMatrixWorld(true)
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity
      for (const p of points) {
        const v = p.clone().applyQuaternion(t.q).add(t.sub).project(cam)
        x0 = Math.min(x0, (v.x + 1) / 2); x1 = Math.max(x1, (v.x + 1) / 2)
        y0 = Math.min(y0, (1 - v.y) / 2); y1 = Math.max(y1, (1 - v.y) / 2)
      }
      console.log(`${w}×${h} Stage 5 outline: x ${x0.toFixed(3)}–${x1.toFixed(3)}, y ${y0.toFixed(3)}–${y1.toFixed(3)} (IMG_7221: x ≈ 0.57–0.77, y ≈ 0.34–0.94)`)
      // IMG_7221: centre ≈ (0.67, 0.64), about 0.6 of the height
      expect(Math.abs((x0 + x1) / 2 - 0.67)).toBeLessThan(0.03)
      expect(Math.abs((y0 + y1) / 2 - 0.64)).toBeLessThan(0.04)
      expect(Math.abs(y1 - y0 - 0.6)).toBeLessThan(0.04)
      expect(x0).toBeGreaterThan(0.45) // the text area on the left stays clear
      expect(Math.min(x0, 1 - x1, y0, 1 - y1)).toBeGreaterThan(0.03)
    })
  }
})

describe('Stage 4 → 5 as the scene draws it (the stage path at the visual progress; the real silhouette)', () => {
  for (const [w, h] of [[1440, 900], [1920, 1080]]) {
    it(`at ${w}×${h} keeps the sub ≥ 2vw from the right and bottom edges however the scroll moves, both ways`, () => {
      const worlds = stageWorlds(points, w, h)
      const out = emptyWorld()
      let right = Infinity
      let bottom = Infinity
      let any = Infinity
      for (const [from, to, rate] of [[0.75, 1, Infinity], [1, 0.75, Infinity], [0.75, 1, 0.08], [1, 0.75, 0.08], [0.6, 1, Infinity], [1, 0.6, Infinity]]) {
        const visual = new VisualProgress(from)
        let p = from
        for (let f = 0; f < 60 * 6; f++) {
          p = rate === Infinity ? to : p + Math.sign(to - p) * Math.min(Math.abs(to - p), rate / 60)
          stageWorld(worlds, visual.step(p, 1 / 60), out)
          const m = onScreen(out, w, h)
          right = Math.min(right, m.right)
          bottom = Math.min(bottom, m.bottom)
          any = Math.min(any, m.margin)
        }
      }
      console.log(`${w}×${h} Stage 4 → 5 as drawn: right ${right.toFixed(1)} px, bottom ${bottom.toFixed(1)} px, any edge ${any.toFixed(1)} px`)
      expect(right).toBeGreaterThan(0.02 * w)
      expect(bottom).toBeGreaterThan(0.02 * w)
      expect(any).toBeGreaterThan(0)
    })
  }
})
