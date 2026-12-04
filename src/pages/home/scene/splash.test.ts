import { Matrix4, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { type Entry, entryHeight, footReach, frontArcs, frontProfile, IRREGULAR } from './entry'
import { KIND_BIG, KIND_BODY, KIND_MICRO, Splash, SPLASH, SPLASH_GLSL, type SplashInput } from './splash'
import { ENV_FUNCS_GLSL, SUB_PATCH, WATER_SHADER } from './shaders'

// a box-shaped sub, 1 m × 0.3 m × 0.6 m, sinking 8 m per unit of visual progress from 0.25 m up at the Hero: its
// underside touches the mean level at vp 0.0125, its top goes under at 0.05, and it is 1.75 m down at 0.25
const points: Vector3[] = []
for (let x = -0.5; x <= 0.5001; x += 0.05) for (let y = -0.15; y <= 0.1501; y += 0.05) for (const z of [-0.3, 0.3]) points.push(new Vector3(x, y, z))
for (let x = -0.5; x <= 0.5001; x += 0.05) for (let z = -0.3; z <= 0.3001; z += 0.05) points.push(new Vector3(x, -0.15, z), new Vector3(x, 0.15, z))
const bottom = points.filter((p) => p.y < -0.149)
const ducts = [new Vector3(-0.45, 0.05, 0.25), new Vector3(-0.45, 0.05, -0.25), new Vector3(0.3, -0.05, 0.25), new Vector3(0.3, -0.05, -0.25)]
const profile = { contact: 0.0125, topUnder: 0.05, cameraUnder: 0.08, settle: 0.22 }
const entry = {
  profile,
  source(vp: number) {
    if (vp <= profile.contact || vp >= profile.topUnder) return 0
    const f = (vp - profile.contact) / (profile.topUnder - profile.contact)
    return Math.sqrt(4 * f * (1 - f))
  },
} as unknown as Entry
const waves = (t: number) => (x: number, z: number) => 0.012 * Math.sin(1.7 * x + 0.9 * t) + 0.008 * Math.sin(2.3 * z - 1.3 * t + 1)
const subAt = (vp: number) => new Matrix4().makeTranslation(0.5, 0.25 - 8 * vp, -3.2)

interface Shown { t: number; vp: number; bubbles: number; count: number; ys: number[]; radii: number[]; kinds: number[]; above: number; fired: number }

/** Runs the splash along visual progress values, one 60 fps frame each, returning what each frame showed. */
function run(s: Splash, vps: number[], t0 = 0) {
  const out: Shown[] = []
  let t = t0
  let prev = vps[0]
  for (const vp of vps) {
    const dt = 1 / 60
    t += dt
    const i: SplashInput = { t, dt, vp, speed: (vp - prev) / dt, sub: subAt(vp), height: waves(t), entry }
    prev = vp
    s.step(i)
    const f = s.frame
    const shown: Shown = { t, vp, bubbles: f.bubbles, count: f.count, ys: [], radii: [], kinds: [], above: 0, fired: s.state.fired }
    for (let k = 0; k < f.count; k++) {
      const [x, y, z, r] = f.data.subarray(k * 4, k * 4 + 4)
      const h = s.heightAt(i, x, z)
      const kind = f.look[k * 4 + 1]
      shown.radii.push(r)
      shown.kinds.push(kind)
      shown.ys.push(y)
      if (y + r >= h) shown.above++
    }
    out.push(shown)
  }
  return out
}
const ramp = (a: number, b: number, secs: number) => Array.from({ length: Math.round(secs * 60) }, (_, k) => a + ((b - a) * (k + 1)) / Math.round(secs * 60))
const hold = (v: number, secs: number) => Array.from({ length: Math.round(secs * 60) }, () => v)
const model = () => new Splash({ points, bottom, ducts })
/** How many anchor depths are passed (with a margin over the waves) by the sub's pose at vp. */
const depthsReachedBy = (s: Splash, vp: number) =>
  s.anchors.reduce((n, a) => n + a.depths.filter((d) => -new Vector3().copy(a.at).applyMatrix4(subAt(vp)).y >= d + 0.025).length, 0)

describe('the entry fires once', () => {
  it('fires on the first touch going forward, not at the Hero', () => {
    const s = model()
    const f = run(s, [...hold(0, 1), ...ramp(0, 0.1, 4)])
    expect(f[59].fired).toBe(0)
    const first = f.findIndex((x) => x.fired === 1)
    expect(first).toBeGreaterThan(60)
    expect(f[first].vp).toBeLessThanOrEqual(profile.contact + 1e-9)
    expect(f.at(-1)!.fired).toBe(1)
  })

  it('small reversals do not fire it again, and it re-arms only back at the Hero', () => {
    const s = model()
    const wiggle = [...ramp(0, 0.06, 2), ...ramp(0.06, 0.02, 0.5), ...ramp(0.02, 0.07, 0.5), ...ramp(0.07, 0.01, 0.6), ...ramp(0.01, 0.1, 1)]
    expect(run(s, wiggle).at(-1)!.fired).toBe(1)
    const again = run(s, [...ramp(0.1, 0, 1.5), ...hold(0, 0.5), ...ramp(0, 0.1, 2)], 10)
    expect(again.at(-1)!.fired).toBe(2)
  })

  it('a page that loads past the surface does not fire until it has been back at the Hero', () => {
    expect(run(model(), hold(0.2, 1)).at(-1)!.fired).toBe(0)
  })
})

describe('trapped air is released progressively, anchor by anchor', () => {
  it('each anchor releases at each of its depths once, in order, only once it is that deep, through the whole dive', () => {
    const s = model()
    run(s, [...ramp(0, 0.25, 10), ...hold(0.25, 2)])
    const R = s.state.releases
    const keys = R.map((r) => `${r.anchor}:${r.depth}`)
    expect(new Set(keys).size).toBe(keys.length) // never twice
    for (const r of R) {
      expect(R.filter((q) => q.anchor === r.anchor && q.depth < r.depth).length).toBe(r.depth) // shallower ones first
      expect(r.vp).toBeGreaterThan(profile.contact - 1e-9)
    }
    // spread over the dive, not all at the first touch: some after the camera has gone under, some near Stage 2
    const vps = R.map((r) => r.vp)
    expect(vps.filter((v) => v < profile.topUnder).length).toBeGreaterThan(3)
    expect(vps.filter((v) => v > profile.cameraUnder).length).toBeGreaterThan(10)
    expect(Math.max(...vps)).toBeGreaterThan(0.15)
    expect(R.length).toBeGreaterThanOrEqual(depthsReachedBy(s, 0.25))
  })

  it('a jump of the visual progress sweeps the skipped stretch: every depth passed in it is released, timed within it', () => {
    const slow = model()
    run(slow, ramp(0, 0.25, 10))
    const fast = model()
    const f = run(fast, [...hold(0, 0.3), ...hold(0.25, 3)])
    expect(f.at(-1)!.fired).toBe(1)
    expect(fast.state.releases.length).toBe(slow.state.releases.length)
    const jumpT = f[18].t
    for (const r of fast.state.releases) {
      expect(r.t).toBeGreaterThan(jumpT - 1 / 60 - 1e-9)
      expect(r.t).toBeLessThanOrEqual(jumpT + 1e-9)
    }
    expect(Math.max(...f.map((x) => x.bubbles))).toBeGreaterThan(30)
  })

  it('scrolling back stops all release and fades the particles out; going on again releases nothing more', () => {
    const s = model()
    run(s, ramp(0, 0.12, 3))
    const n = s.state.releases.length
    const back = run(s, [...ramp(0.12, 0.09, 0.4), ...hold(0.09, 1), ...ramp(0.09, 0.25, 3)], 3)
    expect(s.state.releases.length).toBe(n)
    expect(back.slice(-120).every((x) => x.bubbles === 0)).toBe(true)
    expect(back.at(-1)!.fired).toBe(1)
  })

  it('a small reversal does not stop the release', () => {
    const s = model()
    run(s, [...ramp(0, 0.12, 3), ...ramp(0.12, 0.115, 0.2), ...ramp(0.115, 0.25, 3)])
    expect(s.state.reverseAt).toBeNull()
    expect(s.state.releases.length).toBeGreaterThanOrEqual(depthsReachedBy(s, 0.25))
  })
})

describe('what it shows', () => {
  it('keeps moving while the scroll rests: bubbles rise on the clock', () => {
    const s = model()
    const f = run(s, [...ramp(0, 0.2, 2), ...hold(0.2, 3)])
    const a = f[f.length - 120]
    const b = f[f.length - 90]
    expect(a.bubbles).toBeGreaterThan(5)
    expect(Math.max(...b.ys)).not.toBe(Math.max(...a.ys))
  })

  it('readable bubbles: mostly 5–10 mm, a few 12–18 mm pockets, microbubbles only as texture, a few dozen at most', () => {
    const s = model()
    const f = run(s, [...ramp(0, 0.25, 10), ...hold(0.25, 4)])
    const all = f.flatMap((x) => x.kinds.map((k, j) => [k, x.radii[j]] as const))
    for (const [k, r] of all) {
      if (k === KIND_BODY) expect(r >= 0.005 && r <= 0.01).toBe(true)
      if (k === KIND_BIG) expect(r >= 0.012 && r <= 0.018).toBe(true)
      if (k === KIND_MICRO) expect(r).toBeLessThan(0.0015)
    }
    const readable = f.map((x) => x.kinds.filter((k) => k === KIND_BODY || k === KIND_BIG).length)
    expect(Math.max(...readable)).toBeGreaterThan(6)
    expect(Math.max(...readable)).toBeLessThan(80)
  })

  it('a restrained trail is still there 2–3 s after the camera has gone under', () => {
    const s = model()
    const f = run(s, [...ramp(0, 0.25, 10), ...hold(0.25, 4)])
    const under = f.find((x) => x.vp >= profile.cameraUnder)!.t
    const later = f.filter((x) => x.t > under + 2 && x.t < under + 3)
    expect(later.every((x) => x.bubbles >= 4)).toBe(true)
  })

  it('never a bubble at or above the moving surface, and nothing but bubbles (no droplets)', () => {
    for (const vps of [[...ramp(0, 0.25, 10), ...hold(0.25, 4)], [...hold(0, 0.3), ...hold(0.25, 6)], [...ramp(0, 0.06, 2), ...hold(0.06, 6)]]) {
      const f = run(model(), vps)
      expect(f.reduce((n, x) => n + x.above, 0)).toBe(0)
      for (const x of f) {
        expect(x.count).toBe(x.bubbles)
        for (const k of x.kinds) expect([KIND_MICRO, KIND_BODY, KIND_BIG]).toContain(k)
      }
    }
  })

  it('a shallow depression (1.5–2 cm) while the hull is in the surface, springing back smoothly once it is through', () => {
    const s = model()
    let t = 0
    let deepest = 0
    let after = 0
    let sign = 0
    for (const vp of [...ramp(0, 0.06, 3), ...hold(0.06, 3)]) {
      t += 1 / 60
      s.step({ t, dt: 1 / 60, vp, speed: 0.02, sub: subAt(vp), height: waves(t), entry })
      deepest = Math.min(deepest, s.surface.amp[0])
      if (t > 3 + 1.5) after = Math.max(after, Math.abs(s.surface.amp[0]))
      if (t > 3 && s.surface.amp[0] > 1e-4) sign = 1 // a rebound above the rest level (a ringing spring)
    }
    expect(deepest).toBeLessThan(-0.008)
    expect(deepest).toBeGreaterThan(-0.0201)
    expect(after).toBeLessThan(0.002)
    expect(sign).toBe(0)
  })

  it('the depression hugs the footprint irregularly: its depth varies along the hull, so no clean oval', () => {
    const s = model()
    let t = 0
    for (const vp of ramp(0, 0.03, 1.2)) {
      t += 1 / 60
      s.step({ t, dt: 1 / 60, vp, speed: 0.03, sub: subAt(vp), height: () => 0, entry })
    }
    const f = s.surface.foot
    const depths: number[] = []
    for (let k = 0; k < 72; k++) {
      // just outside the footprint, all the way round
      const a = (k / 72) * 2 * Math.PI
      let r = 0.2
      for (let it = 0; it < 30; it++) {
        const x = f[0] + r * Math.cos(a)
        const z = f[1] + r * Math.sin(a)
        r += 0.02 - footReach(x, z, f, s.surface.half)
      }
      const fr = s.surface.front
      fr[1] = fr[3] = 0 // the depression alone
      depths.push(-entryHeight(f[0] + r * Math.cos(a), f[1] + r * Math.sin(a), t, { ...s.surface, amp: [s.surface.amp[0], 0, 0, 2] }))
    }
    expect(Math.min(...depths)).toBeGreaterThan(0)
    expect((Math.max(...depths) - Math.min(...depths)) / Math.max(...depths)).toBeGreaterThan(0.4)
  })

  it('ripple fronts: at most two, broken into partial arcs (the second more broken), troughs half the crest', () => {
    const angles = Array.from({ length: 720 }, (_, k) => (k / 720) * 2 * Math.PI)
    const gaps = (k: number) => angles.filter((a) => frontArcs(a, k) < 0.05).length / angles.length
    expect(gaps(0)).toBeGreaterThan(0.2)
    expect(gaps(1)).toBeGreaterThan(gaps(0))
    // several separate arcs, not one long one
    const arcs = (k: number) => angles.filter((a, j) => frontArcs(a, k) >= 0.05 && frontArcs(angles[(j + 719) % 720], k) < 0.05).length
    expect(arcs(0)).toBeGreaterThanOrEqual(3)
    let crest = 0
    let trough = 0
    for (let x = -0.3; x <= 0.3; x += 0.001) {
      crest = Math.max(crest, frontProfile(x, IRREGULAR.front))
      trough = Math.min(trough, frontProfile(x, IRREGULAR.front))
    }
    expect(-trough / crest).toBeLessThanOrEqual(0.5 + 1e-9)
  })

  it('the first front spreads and fades; the second is weaker; both are gone within a few seconds', () => {
    const s = model()
    let t = 0
    const seen: number[][] = []
    for (const vp of [...ramp(0, 0.06, 1.5), ...hold(0.06, 4)]) {
      t += 1 / 60
      s.step({ t, dt: 1 / 60, vp, speed: 0.04, sub: subAt(vp), height: waves(t), entry })
      seen.push([...s.surface.front])
    }
    const at = (sec: number) => seen[Math.round(sec * 60) - 1]
    expect(at(1)[0]).toBeGreaterThan(at(0.5)[0]) // it travels
    expect(at(1)[1]).toBeLessThan(at(0.5)[1]) // and fades
    expect(Math.max(...seen.map((f) => f[3]))).toBeLessThan(0.5 * Math.max(...seen.map((f) => f[1])))
    expect(seen.at(-1)![1]).toBe(0)
    expect(seen.at(-1)![3]).toBe(0)
  })

  it('foam: a few small clusters seeded where the hull meets the water, in different directions around it, then gone', () => {
    const s = model()
    let t = 0
    let most = 0
    let spread = Infinity
    for (const vp of [...ramp(0, 0.06, 2), ...hold(0.06, 5)]) {
      t += 1 / 60
      s.step({ t, dt: 1 / 60, vp, speed: 0.03, sub: subAt(vp), height: waves(t), entry })
      const c = s.clusters
      const live: number[][] = []
      for (let k = 0; k < SPLASH.foam.clusters; k++) if (c[k * 4 + 3] > 0) live.push([c[k * 4], c[k * 4 + 1], c[k * 4 + 3]])
      most = Math.max(most, live.length)
      for (const [x, z, r] of live) {
        // attached at the hull's contact (not out in open water, not the middle of the footprint)
        const reach = footReach(x, z, s.surface.ringAt, s.surface.half)
        expect(reach).toBeGreaterThan(-0.12)
        expect(reach).toBeLessThan(0.25)
        expect(r).toBeLessThanOrEqual(SPLASH.foam.size[1])
      }
      for (let a = 0; a < live.length; a++) for (let b = a + 1; b < live.length; b++) spread = Math.min(spread, Math.hypot(live[a][0] - live[b][0], live[a][1] - live[b][1]))
    }
    expect(most).toBeGreaterThanOrEqual(4)
    expect(most).toBeLessThanOrEqual(SPLASH.foam.clusters)
    expect(spread).toBeGreaterThan(0.08) // clear water between them
    expect(s.foam[0]).toBe(0) // all dissolved
  })

  it('the foam is drawn by the water, its traced view and the sub patch alike', () => {
    expect(ENV_FUNCS_GLSL).toContain(SPLASH_GLSL)
    expect(ENV_FUNCS_GLSL).toMatch(/splashFoam\(P\.xz/)
    expect(WATER_SHADER.fragmentShader).toMatch(/splashFoam\(vWorld\.xz/)
    expect(SUB_PATCH.fragmentMain).toMatch(/splashFoam\(ps/)
    expect(SPLASH_GLSL).toContain('uSplashFoam[i]')
    expect(SPLASH_GLSL).not.toContain('uSplashFoot')
    expect(ENV_FUNCS_GLSL).toContain('float entryFronts(vec2 p)')
    expect(SPLASH.boil.max).toBeLessThanOrEqual(16)
  })
})
