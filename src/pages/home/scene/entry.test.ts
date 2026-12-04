// @vitest-environment node
import { NodeIO } from '@gltf-transform/core'
import { Matrix4, Vector3 } from 'three'
import { beforeAll, describe, expect, it } from 'vitest'
import { WAILORD_URL } from '../../../wailord/wailord'
import { CROSSING } from './crossing'
import { emptyWorld, stageWorld, stageWorlds, type StageWorld } from './dive'
import { emptySurface, Entry, ENTRY, ENTRY_GLSL, ENTRY_MAX_HEIGHT, entryHeight, footReach } from './entry'
import { maxCrest, oceanHeight } from './ocean'
import { VisualProgress } from './visualProgress'

// the model as the scene samples it (every count/120th vertex of each part), and the thruster ducts
const points: Vector3[] = []
const ducts: Vector3[] = []
beforeAll(async () => {
  const doc = await new NodeIO().read(`public${WAILORD_URL}`)
  for (const node of doc.getRoot().listNodes()) {
    const m = new Matrix4().fromArray(node.getWorldMatrix())
    if (/^thruster_\d$/.test(node.getName())) ducts.push(new Vector3().applyMatrix4(m))
    const mesh = node.getMesh()
    if (!mesh) continue
    for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute('POSITION')!
      const step = Math.max(1, Math.floor(pos.getCount() / 120))
      const e: number[] = []
      for (let i = 0; i < pos.getCount(); i += step) points.push(new Vector3(...(pos.getElement(i, e) as [number, number, number])).applyMatrix4(m))
    }
  }
})

/** The path pose at a visual progress as the sub's world matrix (the scene adds its hover and lean on top). */
function subMatrix(worlds: StageWorld[], vp: number) {
  const w = stageWorld(worlds, vp, emptyWorld())
  return new Matrix4().compose(w.sub, w.q, new Vector3(1, 1, 1))
}

/** The moving surface the bubbles must stay under: the waves plus the entry's own reaction. */
const surfaceAt = (entry: Entry, worlds: StageWorld[], vp: number, t: number) => {
  const s = entry.surface(vp, subMatrix(worlds, vp), emptySurface())
  return (x: number, z: number) => oceanHeight(x, z, t) + entryHeight(x, z, t, s)
}

const still = { x: 0, y: 0 }

for (const [w, h] of [[1440, 900], [1920, 1080]]) {
  describe(`the water entry at ${w}×${h}`, () => {
    let worlds: StageWorld[]
    let entry: Entry
    beforeAll(() => {
      worlds = stageWorlds(points, w, h)
      entry = new Entry(worlds, points.filter((_, i) => i % 6 === 0), ducts)
    })

    it('takes its moments from the approved path against the surface, in order', () => {
      const p = entry.profile
      expect(0).toBeLessThan(p.contact)
      expect(p.contact).toBeLessThan(p.topUnder)
      expect(p.topUnder).toBeLessThan(p.cameraUnder)
      expect(p.cameraUnder).toBeLessThan(p.settle)
      expect(p.settle).toBeCloseTo(0.205, 3)
      // the sub's lowest point really is at the mean level at contact, its top at topUnder
      expect(entry.submerged(p.contact - 0.001)).toBe(0)
      expect(entry.submerged(p.contact + 0.001)).toBeGreaterThan(0)
      expect(entry.submerged(p.topUnder + 0.001)).toBe(1)
    })

    it('lets the trapped air out of 4–6 places on the top frame and the open ducts', () => {
      const top = Math.max(...points.map((q) => q.y))
      expect(entry.sources.length).toBeGreaterThanOrEqual(4)
      expect(entry.sources.length).toBeLessThanOrEqual(6)
      const frame = entry.sources.filter((s) => s.kind === 'frame')
      const duct = entry.sources.filter((s) => s.kind === 'duct')
      expect(frame.length).toBeGreaterThanOrEqual(2)
      expect(duct.length).toBeGreaterThanOrEqual(1)
      for (const s of frame) expect(s.at.y).toBeGreaterThan(top - 0.06)
      for (const s of duct) expect(ducts.some((d) => d.distanceTo(s.at) < 1e-9)).toBe(true)
      // spread along the hull, not all in one place
      const xs = frame.map((s) => s.at.x)
      expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(0.3)
      for (const s of entry.sources) expect(s.under).toBeGreaterThan(entry.profile.contact)
    })

    it('leaves the Hero and Stage 2 untouched: no reaction before contact or after the ring has died away', () => {
      for (const vp of [0, 0.01, entry.profile.contact - 0.0005, entry.profile.topUnder + 0.1, 0.205, 0.25]) {
        const s = entry.surface(vp, subMatrix(worlds, vp), emptySurface())
        expect(s.amp[3], `vp ${vp}`).toBe(0)
        expect(entryHeight(0.5, -3.4, 7, s)).toBe(0)
      }
      // no foam at the Hero (it rides clear of the crests) nor once the sub is under
      for (const vp of [0, 0.01, entry.profile.topUnder + 0.007, 0.205]) expect(entry.surface(vp, subMatrix(worlds, vp), emptySurface()).foam, `vp ${vp}`).toBe(0)
    })

    it('reacts from first contact, centred on the footprint, and stays restrained', () => {
      const p = entry.profile
      const vp = p.contact + 0.0015
      const s = entry.surface(vp, subMatrix(worlds, vp), emptySurface())
      expect(s.amp[3]).toBe(1)
      expect(s.amp[0]).toBeGreaterThan(0.25 * ENTRY.push.amp) // promptly, not only once it is deep in
      expect(s.foam).toBeGreaterThan(0.5)
      // the rim is the same height all around the footprint's edge, and dies away outward
      const [cx, cz, ux, uz] = s.foot
      const around = [0, 0.7, 1.6, 2.4, 3.1, 4.0, 5.2].map((a) => {
        // walk out along this direction to the footprint's edge
        const dx = Math.cos(a), dz = Math.sin(a)
        let r = 0.001
        while (footReach(cx + dx * r, cz + dz * r, s.foot, s.half) < 0) r += 0.001
        return { edge: entryHeight(cx + dx * r, cz + dz * r, 0, s, false), out: entryHeight(cx + dx * (r + 0.5), cz + dz * (r + 0.5), 0, s, false) }
      })
      for (const a of around) {
        expect(a.edge).toBeCloseTo(around[0].edge, 6) // (walked out in 1 mm steps)
        expect(a.out).toBeLessThan(0.05 * a.edge)
      }
      // elongated like the sub: the edge is further out along its long axis than across it
      const edge = (dx: number, dz: number) => { let r = 0.001; while (footReach(cx + dx * r, cz + dz * r, s.foot, s.half) < 0) r += 0.001; return r }
      expect(edge(ux, uz)).toBeGreaterThan(edge(-uz, ux) + 0.08)
      // restrained (under 2 cm all told), and never anywhere near the camera's safe zone over the waves
      expect(ENTRY_MAX_HEIGHT).toBeLessThan(0.02)
      expect(maxCrest(0) + ENTRY_MAX_HEIGHT).toBeLessThan(CROSSING.safeFrom)
      for (let t = 0; t < 5; t += 0.31) for (let x = -1; x <= 1; x += 0.05) {
        expect(Math.abs(entryHeight(cx + x, cz + 0.3 * x, t, s))).toBeLessThanOrEqual(ENTRY_MAX_HEIGHT + 1e-9)
      }
    })

    it('spreads one ring outward from where the sub went in, as the dive goes on, and lets it die away', () => {
      const p = entry.profile
      const reachOf = (vp: number) => {
        const s = entry.surface(vp, subMatrix(worlds, vp), emptySurface())
        let best = 0
        s.ring.forEach((e, i) => { if (e > s.ring[best]) best = i })
        return { at: (best / (ENTRY.ring.samples - 1)) * ENTRY.ring.max, peak: s.ring[best] * s.amp[2] }
      }
      let prev = reachOf(p.topUnder + 0.002)
      for (let vp = p.topUnder + 0.006; vp < p.topUnder + 0.06; vp += 0.006) {
        const r = reachOf(vp)
        expect(r.at, `vp ${vp}`).toBeGreaterThan(prev.at)
        expect(r.peak, `vp ${vp}`).toBeLessThan(prev.peak)
        prev = r
      }
      // it is faint by the time the camera reaches the surface
      expect(reachOf(p.cameraUnder).peak).toBeLessThan(0.15 * ENTRY.ring.amp)
    })

    it('is a function of the visual progress alone: the same state whatever came before (slow, fast, reversed)', () => {
      const vps = [0.03, 0.045, 0.06, 0.09, 0.12, 0.15]
      const state = (vp: number) => {
        const b = entry.bubblesAt(vp, 3.3, still, () => 0)
        return JSON.stringify([entry.surface(vp, subMatrix(worlds, vp), emptySurface()), Array.from(b.data.subarray(0, b.count * 4)), Array.from(b.look.subarray(0, b.count * 2))])
      }
      const fresh = vps.map(state)
      // run through other states first, in a different order
      for (const vp of [0.2, 0.01, 0.15, 0.03, 0.1]) { entry.surface(vp, subMatrix(worlds, vp), emptySurface()); entry.bubblesAt(vp, 1, still, () => 0) }
      const again = [...vps].reverse().map(state).reverse()
      expect(again).toEqual(fresh)
    })

    it('makes most bubbles microbubbles, with only a few medium ones', () => {
      const n = entry.bubbles.length
      expect(n).toBeGreaterThan(80)
      expect(n).toBeLessThanOrEqual(128)
      expect(entry.bubbles.filter((b) => b.r < 0.0018).length / n).toBeGreaterThan(0.75)
      const medium = entry.bubbles.filter((b) => b.r >= 0.0034).length
      expect(medium).toBeGreaterThan(0)
      expect(medium / n).toBeLessThan(0.08)
    })

    it('releases each bubble on the sub: it starts at one of the places air comes out of, on the path pose then', () => {
      for (const b of entry.bubbles) {
        const m = subMatrix(worlds, b.vp)
        const near = entry.sources.some((s) => s.at.clone().applyMatrix4(m).distanceTo(b.start) < s.spread + 0.006)
        expect(near).toBe(true)
        // and as it forms it is drawn where it starts, on the sub, moving with its bob
        const age = ENTRY.bubbles.form * 0.4
        const f = entry.bubblesAt(b.vp + age, 0, { x: 0.004, y: -0.007 }, () => 1)
        const i = Array.from(f.ids.subarray(0, f.count)).indexOf(entry.bubbles.indexOf(b))
        expect(i).toBeGreaterThanOrEqual(0)
        const d = Math.hypot(f.data[i * 4] - b.start.x - 0.004, f.data[i * 4 + 1] - b.start.y + 0.007, f.data[i * 4 + 2] - b.start.z)
        expect(d).toBeLessThan(b.rise * age * 1.03 + b.wobble * 1.7 + 0.008 * 0.15)
      }
    })

    it('never shows a bubble at or above the moving surface, and fades each one out just below it', () => {
      let shown = 0
      for (let vp = entry.profile.topUnder - 0.01; vp < 0.2; vp += 0.0007) {
        for (const t of [2.2, 5.9, 11.4]) {
          const height = surfaceAt(entry, worlds, vp, t)
          const f = entry.bubblesAt(vp, t, still, height)
          expect(f.above).toBe(0)
          for (let i = 0; i < f.count; i++) {
            const [x, y, z, r] = f.data.subarray(i * 4, i * 4 + 4)
            const gap = height(x, z) - (y + r)
            expect(gap).toBeGreaterThan(ENTRY.bubbles.surfaceGap)
            if (gap < 0.01) expect(f.look[i * 2]).toBeLessThan(0.5)
            shown++
          }
        }
      }
      expect(shown).toBeGreaterThan(2000)
    })

    it('rises: bubbles leave the sub upward, and some of the plume reaches the surface during the dive', () => {
      let reached = 0
      for (const b of entry.bubbles) {
        const y = (vp: number) => b.start.y + b.rise * (vp - b.vp)
        expect(y(b.vp + 0.01)).toBeGreaterThan(b.start.y)
        if (y(ENTRY.bubbles.fade[0]) > -maxCrest(0)) reached++
      }
      expect(reached).toBeGreaterThanOrEqual(5) // the earliest ones; the later ones fade with the plume on the way up
    })

    it('releases the plume while the camera follows the sub down, so it is seen leaving the sub', () => {
      const p = entry.profile
      const during = entry.bubbles.filter((b) => b.vp >= p.cameraUnder - ENTRY.bubbles.beforeCamera && b.vp <= ENTRY.bubbles.lastRelease)
      expect(during.length).toBe(entry.bubbles.length)
      // and each place only once it is under
      for (const b of entry.bubbles) expect(entry.sources.some((s) => b.vp >= s.under + ENTRY.bubbles.delay)).toBe(true)
    })

    it('fades the plume out before the Stage 2 resting pose: nothing from the end of the fade on', () => {
      for (const vp of [ENTRY.bubbles.fade[1], 0.2, 0.205, 0.25]) expect(entry.bubblesAt(vp, 1, still, () => 0).count).toBe(0)
      expect(ENTRY.bubbles.fade[1]).toBeLessThan(entry.profile.settle)
      expect(entry.bubblesAt(0.14, 1, still, () => 0).count).toBeGreaterThan(20)
      const first = entry.bubbles[0].vp
      expect(first).toBeGreaterThanOrEqual(Math.min(...entry.sources.map((s) => s.under)) + ENTRY.bubbles.delay)
      expect(entry.bubblesAt(first - 1e-6, 1, still, () => 0).count).toBe(0) // nothing before the first release
    })

    it('moves every bubble smoothly from frame to frame on a slow scroll (no popping, no jumping between places)', () => {
      const visual = new VisualProgress(0)
      let prev: Map<number, number[]> | null = null
      for (let f = 1; f <= 60 * 14; f++) {
        const t = f / 60
        const vp = visual.step(Math.min(0.25, 0.018 * t), 1 / 60)
        const out = entry.bubblesAt(vp, t, still, () => 0)
        const now = new Map<number, number[]>()
        for (let i = 0; i < out.count; i++) now.set(out.ids[i], [...out.data.subarray(i * 4, i * 4 + 4), out.look[i * 2]])
        if (prev) {
          for (const [id, a] of now) {
            const b = prev.get(id)
            if (!b) { expect(a[4], 'a bubble appears faint, not at once').toBeLessThan(0.35); continue }
            expect(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), `bubble ${id} at ${vp}`).toBeLessThan(0.006)
            expect(Math.abs(a[4] - b[4])).toBeLessThan(0.35)
          }
        }
        prev = now
      }
    })

    it('forms foam on the hull only while it is in the surface', () => {
      const p = entry.profile
      expect(entry.surface(0, subMatrix(worlds, 0), emptySurface()).foam).toBe(0)
      const mid = (p.contact + p.topUnder) / 2
      expect(entry.surface(mid, subMatrix(worlds, mid), emptySurface()).foam).toBe(1)
      expect(entry.surface(p.topUnder + 0.007, subMatrix(worlds, p.topUnder + 0.007), emptySurface()).foam).toBe(0)
    })
  })
}

describe('the entry in GLSL', () => {
  it('is the same sum as entryHeight, with the same numbers', () => {
    expect(ENTRY_GLSL).toContain(`const int ENTRY_RING_N = ${ENTRY.ring.samples};`)
    expect(ENTRY_GLSL).toContain('float entryHeight(vec2 p)')
    expect(ENTRY_GLSL).toContain('vec2 entrySlope(vec2 p)')
    expect(ENTRY_GLSL).toContain(String(ENTRY.ring.max))
    expect(ENTRY_GLSL).toContain(String(ENTRY.lap.reach))
    expect(ENTRY_GLSL).toMatch(/sqrt\(sqrt\(dot\(l2, l2\)\)\)/) // the same rounded-rectangle footprint
  })
})
