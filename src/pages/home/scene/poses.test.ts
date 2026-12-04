import { Quaternion, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { MODEL_BOX } from '../../../wailord/wailord'
import { hover, placeInView, poseQuaternion, STAGES, stageBlend } from './poses'

describe('the five approved stage poses', () => {
  it('alternates the text-safe side and puts the sub on the other side of the screen', () => {
    expect(STAGES.map((s) => s.textSide)).toEqual(['left', 'right', 'left', 'right', 'left'])
    for (const s of STAGES) {
      if (s.textSide === 'left') expect(s.screen.x).toBeGreaterThan(0.55)
      else expect(s.screen.x).toBeLessThan(0.45)
    }
  })

  it('faces the text in stages 1–4 (front +X toward the copy) and stands nose-up in stage 5', () => {
    const front = (i: number) => new Vector3(1, 0, 0).applyQuaternion(poseQuaternion(STAGES[i]))
    for (let i = 0; i < 4; i++) {
      const f = front(i)
      if (STAGES[i].textSide === 'left') expect(f.x).toBeLessThan(-0.5)
      else expect(f.x).toBeGreaterThan(0.5)
    }
    expect(front(4).y).toBeGreaterThan(0.95)
  })

  it('turns between stages through facing the camera, never swinging the tail round', () => {
    for (let i = 0; i < 3; i++) {
      const a = poseQuaternion(STAGES[i])
      const b = poseQuaternion(STAGES[i + 1])
      const mid = a.clone().slerp(b, 0.5)
      expect(new Vector3(1, 0, 0).applyQuaternion(mid).z).toBeGreaterThan(0.5) // front toward the viewer (+Z)
    }
  })
})

describe('whole sub on screen', () => {
  const corners = MODEL_BOX.x.flatMap((x) => MODEL_BOX.y.flatMap((y) => MODEL_BOX.z.map((z) => new Vector3(x, y, z))))
  for (const [w, h] of [[1440, 900], [1920, 1080]]) {
    it(`keeps every stage's sub inside the ${w}×${h} view, clear of its text-safe half`, () => {
      STAGES.forEach((s) => {
        const q = poseQuaternion(s)
        const cam = { ...s.camera, aspect: w / h }
        const p = placeInView(corners, q, cam, s.screen, s.size)
        const halfH = cam.dist * Math.tan((cam.fov * Math.PI) / 360)
        const halfW = halfH * cam.aspect
        const xs: number[] = []
        const ys: number[] = []
        for (const c of corners) {
          const v = c.clone().applyQuaternion(q).multiplyScalar(p.scale)
          xs.push((p.x + v.x + halfW) / (2 * halfW))
          ys.push((halfH - p.y - v.y) / (2 * halfH))
        }
        expect(Math.min(...xs)).toBeGreaterThan(0)
        expect(Math.max(...xs)).toBeLessThan(1)
        expect(Math.min(...ys)).toBeGreaterThan(0.1) // below the stats panel / navbar zone
        expect(Math.max(...ys)).toBeLessThan(1)
        if (s.textSide === 'left') expect(Math.min(...xs)).toBeGreaterThan(0.42)
        else expect(Math.max(...xs)).toBeLessThan(0.58)
      })
    })
  }
})

describe('headlights', () => {
  it('are on only in the deep-water stage, as in the approved render', () => {
    expect(STAGES.map((s) => s.lamps > 0)).toEqual([false, false, false, true, false])
  })
})

describe('camera elevation (tilt)', () => {
  it('shows Stage 1 from slightly below, as the approved surface shot (camera just above the water)', () => {
    const up = new Vector3(0, 1, 0).applyQuaternion(poseQuaternion(STAGES[0]))
    expect(up.z).toBeLessThan(-0.05) // top tipped away from the camera: we see a little of the underside
  })
  it('applies the tilt as a pure camera elevation, on top of the pose', () => {
    const plain = poseQuaternion({ ...STAGES[1], tilt: 0 })
    expect(poseQuaternion(STAGES[1]).angleTo(plain)).toBeCloseTo((Math.abs(STAGES[1].tilt) * Math.PI) / 180, 6)
  })
})

describe('stageBlend: scroll progress → the two stages to mix', () => {
  it('holds each stage around its own scroll position', () => {
    for (let i = 0; i < 5; i++) {
      for (const d of [-0.03, 0, 0.03]) {
        const b = stageBlend(Math.min(1, Math.max(0, i / 4 + d)))
        const at = b.t < 0.5 ? b.from : b.to
        expect(at).toBe(i)
        expect(Math.min(b.t, 1 - b.t)).toBeLessThan(1e-9)
      }
    }
  })
  it('moves continuously in between', () => {
    let prev = 0
    for (let p = 0; p <= 1.0001; p += 0.002) {
      const b = stageBlend(Math.min(p, 1))
      const pos = b.from + b.t
      expect(pos).toBeGreaterThanOrEqual(prev - 1e-9)
      expect(pos - prev).toBeLessThan(0.05) // no jumps
      prev = pos
    }
    expect(prev).toBe(4)
  })
})

describe('placeInView: screen composition → world position and scale', () => {
  // a 1 × 0.2 × 0.4 box around the origin, like the sub
  const box = [-0.5, 0.5].flatMap((x) => [-0.1, 0.1].flatMap((y) => [-0.2, 0.2].map((z) => new Vector3(x, y, z))))
  const cam = { fov: 30, dist: 10, aspect: 16 / 9 }
  const halfH = 10 * Math.tan((15 * Math.PI) / 180)
  const halfW = halfH * cam.aspect

  it('centres the rotated silhouette on the requested screen point', () => {
    const p = placeInView(box, new Quaternion(), cam, { x: 0.75, y: 0.25 }, { axis: 'w', value: 0.4 })
    expect(p.x).toBeCloseTo(0.5 * halfW, 6)
    expect(p.y).toBeCloseTo(0.5 * halfH, 6)
  })

  it('sizes it to the requested fraction of the view width or height', () => {
    const w = placeInView(box, new Quaternion(), cam, { x: 0.5, y: 0.5 }, { axis: 'w', value: 0.4 })
    expect(w.scale * 1).toBeCloseTo(0.4 * 2 * halfW, 6)
    const up = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 2) // standing: length is vertical
    const h = placeInView(box, up, cam, { x: 0.5, y: 0.5 }, { axis: 'h', value: 0.6 })
    expect(h.scale * 1).toBeCloseTo(0.6 * 2 * halfH, 6)
  })
})

describe('hover: continuous idle motion', () => {
  it('is small, bounded and never still', () => {
    let moved = 0
    let prev = hover(0)
    for (let t = 0.05; t < 30; t += 0.05) {
      const h = hover(t)
      expect(Math.abs(h.y)).toBeLessThanOrEqual(0.03)
      expect(Math.abs(h.roll)).toBeLessThanOrEqual((2 * Math.PI) / 180)
      expect(Math.abs(h.y - prev.y)).toBeLessThan(0.002) // smooth
      moved += Math.abs(h.y - prev.y) + Math.abs(h.roll - prev.roll)
      prev = h
    }
    expect(moved).toBeGreaterThan(0.1)
  })
})
