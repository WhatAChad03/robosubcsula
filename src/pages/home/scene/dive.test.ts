import { Euler, PerspectiveCamera, Quaternion, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { MODEL_BOX } from '../../../wailord/wailord'
import { hover, stageBlend } from './poses'
import {
  blendWorld, CAMERA_Y, HERO_BOB_PX, HERO_CLEAR_PX, HERO_GAP_PX, heroGapAt, heroLift, heroRide, crossingZone, awayYaw, depthShade, DIVE_BANK, diveCurves, emptyWorld, HOVER_BOUND,
  BEAM_REACH, BEAM_RISE, LAMP_CURVE, lampLevels, LENS_PORT, rawScroll, stage5Light, stageWorld, WATER_STAGES, segmentOrientation, stageWorlds,
} from './dive'
import { maxCrest, oceanHeight } from './ocean'
import { VisualProgress } from './visualProgress'

const corners = MODEL_BOX.x.flatMap((x) => MODEL_BOX.y.flatMap((y) => MODEL_BOX.z.map((z) => new Vector3(x, y, z))))

function cameraFor(w: number, h: number, camY: number, pitch: number, fov: number) {
  const cam = new PerspectiveCamera(fov, w / h, 0.02, 1000)
  cam.position.set(0, camY, 0)
  cam.rotation.set(pitch, 0, 0)
  cam.updateMatrixWorld(true)
  return cam
}

const toRow = (p: Vector3, cam: PerspectiveCamera, h: number) => ((1 - p.clone().project(cam).y) / 2) * h
const toCol = (p: Vector3, cam: PerspectiveCamera, w: number) => ((p.clone().project(cam).x + 1) / 2) * w

/** World points of the sub's box at the given hover extreme. */
function subPoints(sub: Vector3, q: Quaternion, dy: number, roll: number, pitch: number) {
  const hq = new Quaternion().setFromEuler(new Euler(roll, 0, pitch, 'YZX'))
  return corners.map((c) => c.clone().applyQuaternion(q.clone().multiply(hq)).add(sub).add(new Vector3(0, dy, 0)))
}

describe('stage 1 above the water', () => {
  for (const [w, h] of [[1440, 900], [1920, 1080]]) {
    // the staging only: live, heroRide keeps the gap over the waves (tested below)
    it(`at ${w}×${h} the sub's lowest hover point is designed HERO_GAP_PX above still water right under it`, () => {
      const s = stageWorlds(corners, w, h)[0]
      const cam = cameraFor(w, h, s.camY, s.pitch, s.fov)
      let low = new Vector3(0, Infinity, 0)
      for (const roll of [-HOVER_BOUND.roll, 0, HOVER_BOUND.roll]) {
        for (const pitch of [-HOVER_BOUND.pitch, 0, HOVER_BOUND.pitch]) {
          for (const p of subPoints(s.sub, s.q, -HOVER_BOUND.y, roll, pitch)) if (p.y < low.y) low = p
        }
      }
      const gap = toRow(new Vector3(low.x, 0, low.z), cam, h) - toRow(low, cam, h)
      expect(Math.abs(gap - HERO_GAP_PX)).toBeLessThan(2.5)
    })

    it(`at ${w}×${h} the sub is level, on the right, facing the text, over a dry lens`, () => {
      const s = stageWorlds(corners, w, h)[0]
      const cam = cameraFor(w, h, s.camY, s.pitch, s.fov)
      const nose = new Vector3(1, 0, 0).applyQuaternion(s.q)
      const top = new Vector3(0, 1, 0).applyQuaternion(s.q)
      expect(Math.abs(nose.y)).toBeLessThan(1e-6) // level
      expect(top.y).toBeGreaterThan(0.999999)
      expect(nose.x).toBeLessThan(-0.5) // front toward the text on the left
      const cols = subPoints(s.sub, s.q, 0, 0, 0).map((p) => toCol(p, cam, w))
      expect(Math.min(...cols)).toBeGreaterThan(0.42 * w)
      expect(Math.max(...cols)).toBeLessThan(w)
      expect(Math.abs(s.pitch)).toBeLessThan((4 * Math.PI) / 180) // a nearly level camera: a natural horizon
      const steepest = Math.sin(((s.fov / 2) * Math.PI) / 180 + Math.abs(s.pitch) + 0.02)
      expect(s.camY - LENS_PORT * steepest).toBeGreaterThan(maxCrest(0) + 0.01) // the lens port stays dry
    })
  }
})

describe('stage 5', () => {
  // the side thruster pods (model space): left and right of the long axis
  const SIDE_PODS = [new Vector3(-0.381, 0.065, 0.271), new Vector3(-0.381, 0.066, -0.27), new Vector3(0.239, -0.076, 0.274), new Vector3(0.239, -0.076, -0.272)]
  for (const [w, h] of [[1440, 900], [1920, 1080]]) {
    it(`at ${w}×${h}: seen from overhead, long axis vertical, nose to the top, both side pods symmetric, on the right with room for the text`, () => {
      const s = stageWorlds(corners, w, h)[4]
      expect(Math.abs(s.pitch)).toBeLessThan(1e-9) // the level camera of Stages 2–4
      const cam = cameraFor(w, h, s.camY, s.pitch, s.fov)
      const toCamera = new Vector3(0, s.camY, 0).sub(s.sub).normalize()
      const nose = new Vector3(1, 0, 0).applyQuaternion(s.q)
      const top = new Vector3(0, 1, 0).applyQuaternion(s.q)
      // overhead: the top faces the camera (within a few degrees: only the lens's perspective on a sub right of centre)
      expect(top.dot(toCamera)).toBeGreaterThan(Math.cos((10 * Math.PI) / 180))
      // flat to the picture: the long axis square to the line of sight, so neither the front face (lamps) nor the
      // rear ends point at the camera
      expect(Math.abs(nose.dot(toCamera))).toBeLessThan(Math.sin((10 * Math.PI) / 180))
      // on screen the long axis runs from 6 to 12 o'clock with the nose at the top
      const a = s.sub.clone().addScaledVector(nose, -0.45).project(cam)
      const b = s.sub.clone().addScaledVector(nose, 0.45).project(cam)
      const clock = (Math.atan2((b.x - a.x) * w, (b.y - a.y) * h) * 180) / Math.PI
      expect(Math.abs(clock)).toBeLessThan(2) // 0 = straight up the screen
      // the side pods sit symmetrically either side of the axis
      const cx = toCol(s.sub, cam, w)
      const d = SIDE_PODS.map((p) => toCol(p.clone().applyQuaternion(s.q).add(s.sub), cam, w) - cx)
      expect(Math.sign(d[0])).toBe(-Math.sign(d[1]))
      expect(Math.abs(Math.abs(d[0]) - Math.abs(d[1])) / Math.abs(d[0])).toBeLessThan(0.08)
      expect(Math.abs(Math.abs(d[2]) - Math.abs(d[3])) / Math.abs(d[2])).toBeLessThan(0.08)
      // (its place and size against the reference, from the real outline: diveFraming)
    })
  }
})

describe('stage 4 → 5 like the transitions before it', () => {
  for (const [w, h] of [[1440, 900], [1920, 1080]]) {
    const worlds = stageWorlds(corners, w, h)
    const centreOnScreen = (world: { sub: Vector3; camY: number; pitch: number; fov: number }) => {
      const c = world.sub.clone().project(cameraFor(w, h, world.camY, world.pitch, world.fov))
      return { x: (c.x + 1) / 2, y: (1 - c.y) / 2 }
    }

    it(`at ${w}×${h} travels straight through the middle of the screen, the camera level all the way`, () => {
      const a = centreOnScreen(worlds[3])
      const b = centreOnScreen(worlds[4])
      const out = emptyWorld()
      for (let k = 0; k <= 1.0001; k += 0.02) {
        blendWorld(worlds, 3, 4, k, out)
        expect(Math.abs(out.pitch)).toBeLessThan(1e-9)
        const c = centreOnScreen(out)
        // on the straight line between the two stages, never out toward an edge and back
        const cross = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
        expect(Math.abs(cross) / Math.hypot(b.x - a.x, b.y - a.y)).toBeLessThan(0.004)
      }
      // halfway it crosses the middle column of the screen, over the very centre of the picture (both stages sit
      // low, so the straight line between them runs a little below it)
      const midWorld = blendWorld(worlds, 3, 4, 0.5, out)
      const mid = centreOnScreen(midWorld)
      expect(Math.abs(mid.x - 0.5)).toBeLessThan(0.08)
      const cam = cameraFor(w, h, midWorld.camY, midWorld.pitch, midWorld.fov)
      const rows = subPoints(midWorld.sub, midWorld.q, 0, 0, 0).map((p) => toRow(p, cam, h) / h)
      const cols = subPoints(midWorld.sub, midWorld.q, 0, 0, 0).map((p) => toCol(p, cam, w) / w)
      expect(Math.min(...rows)).toBeLessThan(0.5)
      expect(Math.max(...rows)).toBeGreaterThan(0.5)
      expect(Math.min(...cols)).toBeLessThan(0.5)
      expect(Math.max(...cols)).toBeGreaterThan(0.5)
    })

    it(`at ${w}×${h} turns and travels on the one progress, together: rotation and position share it from start to finish`, () => {
      const out = emptyWorld()
      const q0 = worlds[3].q
      const total = q0.angleTo(worlds[4].q)
      const d = worlds[3].sub.distanceTo(worlds[4].sub)
      for (let k = 0; k <= 1.0001; k += 0.05) {
        blendWorld(worlds, 3, 4, k, out)
        expect(Math.abs(q0.angleTo(out.q) / total - k)).toBeLessThan(0.03)
        expect(Math.abs(worlds[3].sub.distanceTo(out.sub) / d - k)).toBeLessThan(1e-6)
      }
    })

    it(`at ${w}×${h} never flips, goes end-on or turns its front to the camera on the way`, () => {
      const out = emptyWorld()
      const toward = (x: { q: Quaternion; sub: Vector3; camY: number }) =>
        new Vector3(1, 0, 0).applyQuaternion(x.q).dot(new Vector3(0, x.camY, 0).sub(x.sub).normalize())
      const atStage4 = toward(worlds[3])
      const top0 = new Vector3(0, 1, 0).applyQuaternion(worlds[3].q).dot(new Vector3(0, worlds[3].camY, 0).sub(worlds[3].sub).normalize())
      for (let k = 0; k <= 1.0001; k += 0.01) {
        blendWorld(worlds, 3, 4, k, out)
        const nose = new Vector3(1, 0, 0).applyQuaternion(out.q)
        const top = new Vector3(0, 1, 0).applyQuaternion(out.q)
        const toCamera = new Vector3(0, out.camY, 0).sub(out.sub).normalize()
        // no flip: it rolls its top toward the camera, never shows its underside
        expect(top.dot(toCamera)).toBeGreaterThan(Math.min(top0, 0) - 0.02)
        const offAxis = (Math.acos(Math.abs(nose.dot(toCamera))) * 180) / Math.PI
        expect(offAxis).toBeGreaterThan(30) // never end-on
        expect(toward(out)).toBeLessThanOrEqual(atStage4 + 1e-9) // the front only ever turns away from the camera
      }
    })
  }

  for (const [w, h] of [[1440, 900], [1920, 1080]]) {
    it(`at ${w}×${h} follows the same path however fast the scroll, both ways: position and turn never out of step`, () => {
      // the scene's loop: the visual progress follows the scroll, and the pose is the stage path's at the visual progress
      const worlds = stageWorlds(corners, w, h)
      const out = emptyWorld()
      const a = worlds[3]
      const b = worlds[4]
      const d = a.sub.distanceTo(b.sub)
      const total = a.q.angleTo(b.q)
      const accel: Record<string, number> = {}
      for (const [from, to] of [[0.75, 1], [1, 0.75], [0.5, 1], [1, 0.5], [0, 0.5], [0.5, 0]]) {
        const visual = new VisualProgress(from)
        let prev: Vector3 | null = null
        let prev2: Vector3 | null = null
        for (let f = 0; f < 60 * 6; f++) {
          const p = visual.step(to, 1 / 60)
          stageWorld(worlds, p, out)
          // never a jump: the second difference of the sub's place in the picture (px)
          const c = out.sub.clone().project(cameraFor(w, h, out.camY, out.pitch, out.fov))
          const px = new Vector3((c.x * w) / 2, (c.y * h) / 2, 0)
          if (prev && prev2) accel[`${from}→${to}`] = Math.max(accel[`${from}→${to}`] ?? 0, px.clone().sub(prev).sub(prev).add(prev2).length())
          prev2 = prev
          prev = px
          // between Stage 4 and 5: on the straight line from Stage 4 to Stage 5, as far along it as the turn is
          if (p <= 0.75) continue
          const along = out.sub.clone().sub(a.sub).dot(b.sub.clone().sub(a.sub)) / (d * d)
          const off = out.sub.clone().sub(a.sub.clone().lerp(b.sub, along)).length()
          expect(off, `${from}→${to} frame ${f}`).toBeLessThan(0.002)
          expect(Math.abs(along - a.q.angleTo(out.q) / total), `${from}→${to} frame ${f}`).toBeLessThan(0.01)
        }
      }
      // the same in both directions (the visual progress speeds up and slows down alike both ways)
      console.log(`${w}×${h} largest per-frame velocity change on screen (px):`, JSON.stringify(accel))
      expect(accel['1→0.75']).toBeLessThanOrEqual(accel['0.75→1'] * 1.1)
      expect(accel['0.75→1']).toBeLessThanOrEqual(accel['1→0.75'] * 1.1)
    })
  }
})

describe('turns between stages', () => {
  const worlds = stageWorlds(corners, 1440, 900)
  it('never point the front (and headlights) at the camera, in either direction', () => {
    for (let from = 0; from < 4; from++) {
      for (let u = 0; u <= 1.0001; u += 0.01) {
        const q = segmentOrientation(worlds, from, u, new Quaternion())
        const pos = worlds[from].sub.clone().lerp(worlds[from + 1].sub, u)
        const camY = worlds[from].camY + (worlds[from + 1].camY - worlds[from].camY) * u
        const toCamera = new Vector3(0, camY, 0).sub(pos).normalize()
        expect(new Vector3(1, 0, 0).applyQuaternion(q).dot(toCamera)).toBeLessThan(0.8)
      }
    }
  })

  it('swing through the rear/side profile between Stages 2, 3 and 4 (the front turns away mid-way)', () => {
    for (const from of [1, 2]) {
      const mid = new Vector3(1, 0, 0).applyQuaternion(segmentOrientation(worlds, from, 0.5, new Quaternion()))
      expect(mid.z).toBeLessThan(-0.5) // front pointing away from the camera
    }
  })

  it('start and end on the stage poses, continuously', () => {
    for (let from = 0; from < 4; from++) {
      expect(segmentOrientation(worlds, from, 0, new Quaternion()).angleTo(worlds[from].q)).toBeLessThan(1e-6)
      expect(segmentOrientation(worlds, from, 1, new Quaternion()).angleTo(worlds[from + 1].q)).toBeLessThan(1e-6)
      let prev = segmentOrientation(worlds, from, 0, new Quaternion())
      for (let u = 0.01; u <= 1.0001; u += 0.01) {
        const q = segmentOrientation(worlds, from, u, new Quaternion())
        expect(q.angleTo(prev)).toBeLessThan(0.1) // no snapping
        prev = q
      }
    }
  })
})

describe('headlights, Stage 3 → 4 → 5', () => {
  const at = (p: number) => lampLevels(p)
  it('the lenses ignite first, as the sub all but settles: off to 68.4%, through their curve to full at 70%', () => {
    for (let p = 0; p <= 0.684; p += 0.0005) expect(at(p)).toMatchObject({ lens: 0, beams: 0, reach: 0 })
    expect(LAMP_CURVE.map(([p, v]) => [p, v])).toEqual([[0.684, 0], [0.688, 0.2], [0.692, 0.52], [0.696, 0.84], [0.7, 1]])
    for (const [p, v] of LAMP_CURVE) expect(at(p).lens, `${p}`).toBeCloseTo(v, 9)
    // the sub has all but settled into Stage 4 when they light (95% of the way, on stageBlend's eased move)
    const s = (e0: number, e1: number, x: number) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t) }
    expect(s(0.18, 0.82, (0.684 - 0.5) * 4)).toBeGreaterThan(0.95)
  })

  it('then the beams strengthen as their front reaches out from the lamps, never ahead of the lenses; all full by 72.2%', () => {
    expect(BEAM_RISE).toEqual([0.692, 0.714])
    expect(BEAM_REACH).toEqual([0.695, 0.722])
    for (let p = 0.5; p <= 0.75; p += 0.0005) {
      const l = at(p)
      expect(l.beams).toBeLessThanOrEqual(l.lens + 1e-12) // the light leaves the lenses, not the other way round
      expect(l.reach).toBeLessThanOrEqual(l.lens + 1e-12)
      if (l.beams === 0) expect(l.reach).toBe(0)
    }
    expect(at(0.692).lens).toBeGreaterThan(0.5) // the lenses are well alight before any beam shows
    for (let p = 0.722; p <= 0.75; p += 0.0005) expect(at(p)).toMatchObject({ lens: 1, beams: 1, reach: 1 })
  })

  it('never flash or step: lenses, beams and reach each rise steadily from rest (a function of the visual progress alone)', () => {
    for (const k of ['lens', 'beams', 'reach'] as const) {
      let prev = at(0.68)[k]
      let prevSlope = 0
      for (let p = 0.68; p <= 0.74; p += 0.00005) {
        const v = at(p)[k]
        expect(v).toBeGreaterThanOrEqual(prev - 1e-12) // only ever rising
        expect(v - prev, `${k} ${p}`).toBeLessThan(0.005) // no jump
        const slope = (v - prev) / 0.00005
        expect(Math.abs(slope - prevSlope), `${k} ${p}`).toBeLessThan(5) // no kink in the rate either (smooth)
        prev = v
        prevSlope = slope
      }
    }
    expect(at(0.684 + 5e-4).lens).toBeLessThan(0.02) // eases in from nothing
  })

  it('are read from the raw page scroll, scrollY / (scrollHeight − innerHeight), the same however the page got there', () => {
    expect(rawScroll(0, 4500, 900)).toBe(0)
    expect(rawScroll(2484, 4500, 900)).toBe(2484 / 3600) // 69%
    expect(rawScroll(3600, 4500, 900)).toBe(1)
    expect(rawScroll(-40, 4500, 900)).toBe(0) // overscroll bounce
    expect(rawScroll(3700, 4500, 900)).toBe(1)
    expect(rawScroll(0, 900, 900)).toBe(0) // nothing to scroll
    // the same pixel gives the same light, arriving from above, from below or after any number of direction changes
    const visits = [2466, 2484, 2520, 2556, 2592, 2628, 2592, 2466, 2628, 2484, 2600, 2520, 2466]
    const seen = new Map<number, string>()
    for (const y of visits) {
      const l = JSON.stringify(lampLevels(rawScroll(y, 4500, 900)))
      if (seen.has(y)) expect(l).toBe(seen.get(y))
      seen.set(y, l)
    }
  })

  it('are completely off well before Stage 5 (beams first), exactly as approved', () => {
    const offBeams = [...Array(1000).keys()].map((i) => 0.75 + (i / 1000) * 0.25).find((p) => at(p).beams === 0)!
    const offLens = [...Array(1000).keys()].map((i) => 0.75 + (i / 1000) * 0.25).find((p) => at(p).lens === 0)!
    expect(offBeams).toBeLessThanOrEqual(offLens)
    expect((offLens - 0.75) / 0.25).toBeLessThan(0.5)
    expect(at(1)).toMatchObject({ lens: 0, beams: 0 })
  })
})

describe('Stage 5 visibility light', () => {
  it('is off through Stage 4 (whatever the headlights do) and comes up only on the way into Stage 5', () => {
    for (let p = 0; p <= 0.75; p += 0.0005) expect(stage5Light(p)).toBe(0)
    let prev = 0
    for (let p = 0.75; p <= 1.00001; p += 0.0005) {
      const v = stage5Light(p)
      expect(v).toBeGreaterThanOrEqual(prev - 1e-12) // rises smoothly, both ways the same (a function of progress)
      expect(v - prev).toBeLessThan(0.02)
      prev = v
    }
    expect(stage5Light(1)).toBe(1)
    // independent of the headlights: no lamp light at all while it is up
    for (let p = 0.9; p <= 1.00001; p += 0.001) expect(lampLevels(p)).toMatchObject({ lens: 0, beams: 0 })
  })
})

describe('underwater stages', () => {
  it('have the camera and the whole sub below the surface, deeper stage by stage', () => {
    const worlds = stageWorlds(corners, 1920, 1080)
    for (let i = 1; i < 5; i++) {
      const top = Math.max(...subPoints(worlds[i].sub, worlds[i].q, HOVER_BOUND.y, 0, 0).map((p) => p.y))
      expect(top).toBeLessThan(-maxCrest(0) - 0.2)
      expect(worlds[i].camY).toBeLessThan(-1)
      if (i > 1) expect(worlds[i].camY).toBeLessThan(worlds[i - 1].camY)
    }
  })

  it('shades by depth continuously, from 0 at the surface', () => {
    expect(depthShade(CAMERA_Y[0])).toBe(0)
    expect(depthShade(0)).toBe(0)
    expect(depthShade(-1.7)).toBeCloseTo(0.35, 1)
    expect(depthShade(-14)).toBeGreaterThan(0.95)
  })
})

describe('the dive, stage 1 → 2', () => {
  const D = 180 / Math.PI
  for (const [w, h] of [[1440, 900], [1920, 1080]]) {
    const worlds = stageWorlds(corners, w, h)
    const at = (k: number) => {
      const t = stageWorld(worlds, k / 4, emptyWorld()) // k: the position through the segment (0–1)
      const ys = subPoints(t.sub, t.q, 0, 0, 0).map((p) => p.y)
      return { ...t, sub: t.sub.clone(), q: t.q.clone(), bottom: Math.min(...ys), top: Math.max(...ys) }
    }
    const first = (pred: (s: ReturnType<typeof at>) => boolean) => {
      for (let k = 0; k <= 1.0001; k += 0.001) if (pred(at(k))) return k
      return 2
    }

    it(`at ${w}×${h} starts and ends exactly on the settled Hero and Stage 2 poses`, () => {
      for (const [k, s] of [[0, worlds[0]], [1, worlds[1]]] as const) {
        const t = at(k)
        expect(t.sub.distanceTo(s.sub)).toBeLessThan(1e-9)
        expect(t.q.angleTo(s.q)).toBeLessThan(1e-6)
        expect([t.camY, t.pitch, t.fov].map((x, i) => x - [s.camY, s.pitch, s.fov][i]).every((d) => Math.abs(d) < 1e-9)).toBe(true)
      }
    })

    it(`at ${w}×${h} takes the sub fully under before the camera itself goes through the surface`, () => {
      const subEnters = first((s) => s.bottom < maxCrest(0))
      const subUnder = first((s) => s.top < -maxCrest(0))
      const camWet = first((s) => s.camY < maxCrest(0) + 0.01) // the camera reaching the crests
      expect(subEnters).toBeLessThan(subUnder)
      expect(subUnder).toBeLessThan(camWet) // the camera is never at the surface while the sub is crossing it
      expect(camWet - subUnder).toBeLessThan(0.25) // but it follows soon after
    })

    it(`at ${w}×${h} keeps the long body nearly level: pitch within ±8°, roll within ±3° with the hover`, () => {
      for (let k = 0; k <= 1.0001; k += 0.005) {
        const t = at(k)
        const nose = new Vector3(1, 0, 0).applyQuaternion(t.q)
        // the world pitch of the long axis, with the hover's own pitch on top
        expect(Math.abs(Math.asin(nose.y) * D) + HOVER_BOUND.pitch * D).toBeLessThan(8)
        // the roll about the long axis: never more than its share (by the move's progress) of Stage 2's own
        // approved roll (its view tilt: the sub seen from 14° below), plus the hover and the lean into the travel
        expect(rollOf(t.q) - diveCurves(k).move * rollOf(worlds[1].q) + HOVER_BOUND.roll * D + DIVE_BANK).toBeLessThan(3)
      }
      expect(Math.abs(diveCurves(0.2).dip)).toBeGreaterThan(0.5) // a slight nose-down on the way in
    })

    it(`at ${w}×${h} travels across the screen and turns together, in step all the way to Stage 2`, () => {
      const h0 = heading(at(0).q)
      const h1 = h0 + (awayYaw(WATER_STAGES[0].yaw, WATER_STAGES[1].yaw) - WATER_STAGES[0].yaw)
      const screenX = (t: ReturnType<typeof at>) => toCol(t.sub, cameraFor(w, h, t.camY, t.pitch, t.fov), w)
      const x0 = screenX(at(0))
      const x1 = screenX(at(1))
      let prevX = x0
      let prevH = h0
      for (let k = 0; k <= 1.0001; k += 0.002) {
        const t = at(k)
        const x = screenX(t)
        let hd = heading(t.q)
        while (hd - prevH > 180) hd -= 360
        while (hd - prevH < -180) hd += 360
        expect(Math.abs((hd - h0) / (h1 - h0) - (x - x0) / (x1 - x0))).toBeLessThan(0.06) // in step: never turning in place
        expect(x).toBeLessThanOrEqual(prevX + 1e-6) // always on across the screen toward Stage 2: no pause, no going back
        expect((hd - prevH) * Math.sign(h1 - h0)).toBeGreaterThanOrEqual(-1e-6)
        prevX = x
        prevH = hd
      }
    })

    it(`at ${w}×${h} turns at a speed that rises smoothly from rest and falls back, like Stage 2 → 3`, () => {
      const speeds = (from: number) => {
        const out: number[] = []
        const ds = 0.002
        let prev = stageWorld(worlds, from / 4, emptyWorld()).q.clone()
        for (let seg = ds; seg <= 1 + 1e-9; seg += ds) {
          const q = stageWorld(worlds, (from + Math.min(seg, 1)) / 4, emptyWorld()).q
          out.push((prev.angleTo(q) * D) / ds)
          prev = q.clone()
        }
        return out
      }
      const dive = speeds(0)
      const next = speeds(1)
      const peak = Math.max(...dive)
      expect(dive[0]).toBeLessThan(peak * 0.02) // from rest
      expect(dive.at(-1)!).toBeLessThan(peak * 0.02) // to rest
      for (let i = 1; i < dive.length; i++) expect(Math.abs(dive[i] - dive[i - 1])).toBeLessThan(peak * 0.03) // no jolt
      // one rise and one fall: no hesitation in the middle
      const top = dive.indexOf(peak)
      for (let i = 1; i <= top; i++) expect(dive[i]).toBeGreaterThanOrEqual(dive[i - 1] - peak * 0.01)
      for (let i = top + 1; i < dive.length; i++) expect(dive[i]).toBeLessThanOrEqual(dive[i - 1] + peak * 0.01)
      expect(peak).toBeLessThan(1.25 * Math.max(...next)) // a longer turn (242° vs 207°) over the same stretch of scroll
      // on the very curve every other transition moves on
      for (let u = 0; u <= 1; u += 0.01) expect(diveCurves(u).move).toBeCloseTo(stageBlend((1 + u) / 4).t, 9)
    })

    it(`at ${w}×${h} passes its rear view briefly, while travelling: no longer than Stage 2 → 3 does`, () => {
      const rearShare = (from: number) => {
        let n = 0
        let rear = 0
        for (let k = 0; k <= 1.0001; k += 0.002) {
          const t = stageWorld(worlds, (from + k) / 4, emptyWorld())
          const nose = new Vector3(1, 0, 0).applyQuaternion(t.q)
          const ray = t.sub.clone().sub(new Vector3(0, t.camY, 0)).normalize()
          if (nose.dot(ray) > Math.cos(Math.PI / 4)) rear++ // pointing away within 45° of the sightline
          n++
        }
        return rear / n
      }
      expect(rearShare(0)).toBeLessThanOrEqual(rearShare(1) * 1.1)
    })

    it(`at ${w}×${h} turns by yaw through its rear, never front to the camera`, () => {
      const front0 = (() => {
        const t = at(0)
        return -new Vector3(1, 0, 0).applyQuaternion(t.q).dot(t.sub.clone().sub(new Vector3(0, t.camY, 0)).normalize())
      })()
      for (let k = 0; k <= 1.0001; k += 0.002) {
        const t = at(k)
        const nose = new Vector3(1, 0, 0).applyQuaternion(t.q)
        const ray = t.sub.clone().sub(new Vector3(0, t.camY, 0)).normalize()
        expect(-nose.dot(ray)).toBeLessThanOrEqual(front0 + 0.002) // the front never turns more toward the camera than the hero's
      }
    })

    it(`at ${w}×${h} keeps the whole sub on screen, growing and shrinking smoothly`, () => {
      let prevW = 0
      for (let k = 0; k <= 1.0001; k += 0.002) {
        const t = at(k)
        const cam = cameraFor(w, h, t.camY, t.pitch, t.fov)
        const pts = subPoints(t.sub, t.q, 0, 0, 0)
        const cols = pts.map((p) => toCol(p, cam, w))
        const rows = pts.map((p) => toRow(p, cam, h))
        expect(Math.min(Math.min(...cols), w - Math.max(...cols), Math.min(...rows), h - Math.max(...rows))).toBeGreaterThan(20)
        const dist = t.sub.distanceTo(new Vector3(0, t.camY, 0))
        if (prevW) expect(Math.abs(dist - prevW)).toBeLessThan(0.01) // no sudden change of distance (scale)
        prevW = dist
      }
    })

    it(`at ${w}×${h} moves continuously (no jumps)`, () => {
      let prev = at(0)
      for (let k = 0.002; k <= 1; k += 0.002) {
        const s = at(k)
        expect(Math.abs(s.camY - prev.camY)).toBeLessThan(0.02)
        expect(s.sub.distanceTo(prev.sub)).toBeLessThan(0.02)
        expect(s.q.angleTo(prev.q)).toBeLessThan(0.05)
        prev = s
      }
    })

    it(`at ${w}×${h} turns without hesitating anywhere when scrolled slowly, as the scene follows it (both ways)`, () => {
      for (const [scrollAt, p0] of [[(t: number) => Math.min(0.25, (t / 12) * 0.25), 0], [(t: number) => Math.max(0, 0.25 - (t / 12) * 0.25), 0.25]] as const) {
        const sp = sceneFollow(worlds, p0)
        let prev = sp.step(scrollAt(0), 1 / 60).q.clone()
        const speed: number[] = []
        for (let f = 1; f < 16 * 60; f++) {
          const q = sp.step(scrollAt(f / 60), 1 / 60).q
          speed.push(prev.angleTo(q) * 60 * D)
          prev = q.clone()
        }
        const peak = Math.max(...speed)
        const top = speed.indexOf(peak)
        for (let i = 1; i <= top; i++) expect(speed[i]).toBeGreaterThanOrEqual(speed[i - 1] - peak * 0.02)
        for (let i = top + 1; i < speed.length; i++) expect(speed[i]).toBeLessThanOrEqual(speed[i - 1] + peak * 0.02)
      }
    })

    it(`at ${w}×${h} draws one path both ways, however the scroll moves, with no overshoot`, () => {
      // the scene's own following, frame by frame: slow forward, slow reverse, fast scrubbing back and forth
      const runs: [string, (t: number) => number, number, number][] = [
        ['slow forward', (t) => Math.min(0.25, (t / 10) * 0.25), 0, 12],
        ['slow reverse', (t) => Math.max(0, 0.25 - (t / 10) * 0.25), 0.25, 12],
        ['scrub', (t) => (Math.floor(t / 0.7) % 2 ? 0 : 0.25), 0, 8],
      ]
      const onPath = emptyWorld()
      for (const [, scrollAt, p0, secs] of runs) {
        const sp = sceneFollow(worlds, p0)
        for (let f = 0; f < secs * 60; f++) {
          const drawn = sp.step(scrollAt(f / 60), 1 / 60)
          const p = sp.visual.value
          expect(p).toBeGreaterThanOrEqual(-1e-9)
          expect(p).toBeLessThanOrEqual(0.25 + 1e-9) // never past Stage 2 (no overshoot)
          if (p * 4 < 0.82) {
            stageWorld(worlds, p, onPath) // exactly the path's pose for where it is along it
            expect(drawn.sub.distanceTo(onPath.sub)).toBeLessThan(1e-9)
            expect(drawn.q.angleTo(onPath.q)).toBeLessThan(1e-6)
            expect(Math.abs(drawn.camY - onPath.camY) + Math.abs(drawn.pitch - onPath.pitch)).toBeLessThan(1e-9)
          }
        }
      }
    })
  }
})

/** Roll about the long axis relative to the horizon, degrees (absolute). */
function rollOf(q: Quaternion) {
  const nose = new Vector3(1, 0, 0).applyQuaternion(q)
  const top = new Vector3(0, 1, 0).applyQuaternion(q)
  const side = nose.clone().cross(new Vector3(0, 1, 0)).normalize()
  return Math.abs(Math.asin(top.dot(side))) * (180 / Math.PI)
}

/** Heading of the long axis in the horizontal plane, degrees (the yaw convention of the stage poses). */
function heading(q: Quaternion) {
  const nose = new Vector3(1, 0, 0).applyQuaternion(q)
  return Math.atan2(-nose.z, nose.x) * (180 / Math.PI)
}

/** The scene's following (../waterScene update): the visual progress toward the scroll, the stage path's pose at it. */
function sceneFollow(worlds: ReturnType<typeof stageWorlds>, p0: number) {
  const visual = new VisualProgress(p0)
  const out = emptyWorld()
  return {
    visual,
    step(scroll: number, dt: number) {
      return stageWorld(worlds, visual.step(scroll, dt), out)
    },
  }
}

describe('crossing the surface', () => {
  const zone = crossingZone()

  it('covers the stretch of scroll where the lens is within reach of the waves', () => {
    expect(zone.start).toBeGreaterThan(0.05)
    expect(zone.end).toBeLessThan(0.12)
    expect(zone.end - zone.start).toBeGreaterThan(0.015)
  })
  // (the pace through it, however fast the scroll: visualProgress.test.ts)
})

describe('the hero ride over the live waves', () => {
  // the box's underside, as a grid (the scene uses the model's real underside vertices)
  const under: Vector3[] = []
  for (let i = 0; i <= 6; i++) for (let j = 0; j <= 4; j++) {
    under.push(new Vector3(MODEL_BOX.x[0] + (i / 6) * 0.98, MODEL_BOX.y[0], MODEL_BOX.z[0] + (j / 4) * 0.702))
  }

  /** The idle hero for `seconds` at 60 fps, as the scene draws it: per frame the sub's y and its clearance, px. */
  function idle(w: number, h: number, t0: number, seconds: number) {
    const s = stageWorlds(corners, w, h)[0]
    const cam = cameraFor(w, h, s.camY, s.pitch, s.fov)
    const gapAt = heroGapAt(cam, h)
    const frames: { y: number; gap: number }[] = []
    for (let f = 0; f <= seconds * 60; f++) {
      const t = t0 + f / 60
      const hv = hover(t)
      const q = s.q.clone().multiply(new Quaternion().setFromEuler(new Euler(hv.roll, 0, hv.pitch, 'YZX')))
      const centre = s.sub.clone().add(new Vector3(hv.x, hv.y, 0))
      const pts = under.map((p) => p.clone().applyQuaternion(q).add(centre))
      const lowest = Math.min(...pts.map((p) => p.y))
      const dy = heroRide(pts, lowest, t, oceanHeight, gapAt, hv.y) - lowest
      let gap = Infinity
      for (const p of pts) {
        p.y += dy
        gap = Math.min(gap, toRow(new Vector3(p.x, oceanHeight(p.x, p.z, t), p.z), cam, h) - toRow(p, cam, h))
      }
      frames.push({ y: centre.y + dy, gap })
    }
    return frames
  }

  for (const [w, h] of [[1440, 900], [1920, 1080]]) {
    it(`at ${w}×${h} keeps 10–18 px over the water under it through whole idle cycles`, () => {
      for (const t0 of [0, 37.3, 400]) {
        const gaps = idle(w, h, t0, 12).map((f) => f.gap)
        expect(Math.min(...gaps)).toBeGreaterThan(10.5)
        expect(Math.max(...gaps)).toBeLessThan(17.5)
      }
    }, 30000)

    it(`at ${w}×${h} follows the crests smoothly both ways: no jumps or kinks in its height`, () => {
      const ys = idle(w, h, 0, 12).map((f) => f.y)
      const dt = 1 / 60
      for (let i = 2; i < ys.length; i++) {
        expect(Math.abs(ys[i] - ys[i - 1]) / dt).toBeLessThan(0.12) // m/s
        expect(Math.abs(ys[i] - 2 * ys[i - 1] + ys[i - 2]) / (dt * dt)).toBeLessThan(2.5) // m/s²: no sudden jerks
      }
    })
  }

  it('bobs only a little on its own: about ±HERO_BOB_PX over flat water', () => {
    const s = stageWorlds(corners, 1440, 900)[0]
    const cam = cameraFor(1440, 900, s.camY, s.pitch, s.fov)
    const gapAt = heroGapAt(cam, 900)
    const pts = under.map((p) => p.clone().add(s.sub))
    const lowest = Math.min(...pts.map((p) => p.y))
    const flat = () => 0
    const perPx = Math.min(...pts.map(gapAt)) / HERO_CLEAR_PX
    const px = (hy: number) => (heroRide(pts, lowest, 0, flat, gapAt, hy) - lowest) / perPx
    const rest = px(0)
    expect(px(HOVER_BOUND.y) - rest).toBeCloseTo(HERO_BOB_PX, 1)
    expect(px(-HOVER_BOUND.y) - rest).toBeCloseTo(-HERO_BOB_PX, 1)
  })
})

describe('stage 4 → 5 framing', () => {
  const camSpace = (world: { sub: Vector3; camY: number; pitch: number }) =>
    world.sub.clone().sub(new Vector3(0, world.camY, 0)).applyAxisAngle(new Vector3(1, 0, 0), -world.pitch)

  for (const [w, h] of [[1440, 900], [1920, 1080]]) {
    const worlds = stageWorlds(corners, w, h)

    it(`at ${w}×${h} moves the sub's framing (its place relative to the camera) straight from Stage 4 to Stage 5`, () => {
      const a = camSpace(worlds[3])
      const b = camSpace(worlds[4])
      const out = emptyWorld()
      for (let k = 0; k <= 1; k += 0.05) {
        const c = camSpace(blendWorld(worlds, 3, 4, k, out))
        expect(c.distanceTo(a.clone().lerp(b, k))).toBeLessThan(1e-6)
      }
      expect(blendWorld(worlds, 3, 4, 0, out).sub.distanceTo(worlds[3].sub)).toBeLessThan(1e-9) // settled poses kept
      expect(blendWorld(worlds, 3, 4, 1, out).sub.distanceTo(worlds[4].sub)).toBeLessThan(1e-9)
    })

    // (how close it comes to the edges however the scroll moves: from the real outline, see diveFraming)
  }
})

describe('the wave ride while the sub goes down', () => {
  it('only ever adds what the waves need at the hero height, fading out: it never pulls the diving sub back up', () => {
    const s = stageWorlds(corners, 1440, 900)[0]
    const cam = cameraFor(1440, 900, s.camY, s.pitch, s.fov)
    const gapAt = heroGapAt(cam, 900)
    const under = [-0.49, 0, 0.49].flatMap((x) => [-0.35, 0.35].map((z) => new Vector3(x, MODEL_BOX.y[0], z)))
    for (const drop of [0, 0.2, 0.5, 1]) {
      for (const share of [1, 0.6, 0.2]) {
        const pts = under.map((p) => p.clone().applyQuaternion(s.q).add(s.sub).add(new Vector3(0, -drop, 0)))
        const lowest = Math.min(...pts.map((p) => p.y))
        const lift = heroLift(pts, lowest, 3.1, oceanHeight, gapAt, 0, drop, share)
        expect(Math.abs(lift)).toBeLessThan((maxCrest(0) + 0.05) * share + 1e-9)
      }
    }
  })
})
