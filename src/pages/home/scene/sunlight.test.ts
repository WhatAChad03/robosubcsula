import { describe, expect, it } from 'vitest'
import { BACKDROP_SHADER, WATER_SHADER } from './shaders'
import { stageBlend } from './poses'
import { SUNLIGHT, shaftWeight, stage3Sunlight, sunLayout } from './sunlight'

const range = (a: number, b: number, step = 0.0005) => Array.from({ length: Math.round((b - a) / step) + 1 }, (_, i) => a + i * step)

describe('Stage 3 sunlight: gated by the visual progress', () => {
  it('is exactly zero through vp 0.30 (Hero and Stage 2 untouched)', () => {
    for (const vp of range(0, 0.3)) expect(stage3Sunlight(vp)).toBe(0)
  })

  it('is exactly zero again before the Stage 4 resting pose and through Stage 5', () => {
    for (const vp of range(SUNLIGHT.out[1], 1)) expect(stage3Sunlight(vp)).toBe(0)
    expect(SUNLIGHT.out[1]).toBeLessThan(0.705) // Stage 4's rest begins at 0.705
  })

  it('fades in gradually during the Stage 2 → 3 descent and is full only near the settled Stage 3 pose', () => {
    const up = range(0.3, 0.455)
    for (let i = 1; i < up.length; i++) expect(stage3Sunlight(up[i])).toBeGreaterThanOrEqual(stage3Sunlight(up[i - 1]))
    // still well short of full halfway down, and not full until the sub has nearly settled
    expect(stage3Sunlight(0.375)).toBeLessThan(0.6)
    const firstFull = up.find((vp) => stage3Sunlight(vp) === 1)!
    expect(stageBlend(firstFull).t).toBeGreaterThan(0.97)
  })

  it('is exactly full over the settled Stage 3 pose', () => {
    for (const vp of range(0.455, 0.545)) expect(stage3Sunlight(vp)).toBe(1)
  })

  it('begins fading only once the Stage 3 → 4 move has begun, and falls steadily to zero', () => {
    const down = range(0.545, 0.705)
    for (let i = 1; i < down.length; i++) expect(stage3Sunlight(down[i])).toBeLessThanOrEqual(stage3Sunlight(down[i - 1]))
    expect(SUNLIGHT.out[0]).toBeGreaterThanOrEqual(0.545)
    expect(stage3Sunlight(0.6)).toBeLessThan(1)
  })

  it('never jumps: at most a small change per 0.0005 of visual progress', () => {
    const all = range(0, 1)
    for (let i = 1; i < all.length; i++) expect(Math.abs(stage3Sunlight(all[i]) - stage3Sunlight(all[i - 1]))).toBeLessThan(0.012)
  })

  it('depends on the visual progress alone: the same value forward and in reverse', () => {
    const fwd = range(0, 1).map(stage3Sunlight)
    const rev = range(0, 1).reverse().map(stage3Sunlight).reverse()
    expect(rev).toEqual(fwd)
  })
})

describe('Stage 3 sunlight: the shafts', () => {
  const aspects = [1440 / 900, 1920 / 1080]

  it('two or three broad shafts, one clearly the strongest', () => {
    expect(SUNLIGHT.shafts.length).toBeGreaterThanOrEqual(2)
    expect(SUNLIGHT.shafts.length).toBeLessThanOrEqual(3)
    const s = SUNLIGHT.shafts.map((x) => x.strength).sort((a, b) => b - a)
    expect(s[0]).toBe(1)
    expect(s[1]).toBeLessThan(0.8)
    for (const x of SUNLIGHT.shafts) expect(x.width).toBeGreaterThanOrEqual(0.05) // broad: a twentieth of the screen height or more
  })

  it('descend from above the frame', () => {
    for (const a of aspects) expect(sunLayout(a).source[1]).toBeGreaterThan(Math.tan(((26 / 2) * Math.PI) / 180))
  })

  it('the strongest sits behind and just above the submarine at the settled Stage 3 pose', () => {
    for (const a of aspects) {
      // above the sub (its body spans about x 0.5–0.98, y 0.38–0.66 of the screen at Stage 3)
      expect(shaftWeight(0.74, 0.34, a)).toBeGreaterThan(0.7)
      // the strongest shaft carries the light there
      const [k] = shaftWeight.parts(0.74, 0.34, a).map((w, i) => [i, w]).sort((x, y) => y[1] - x[1])[0]
      expect(SUNLIGHT.shafts[k].strength).toBe(1)
    }
  })

  it('leave the copy on the left calm', () => {
    for (const a of aspects) {
      let most = 0
      for (let x = 0.04; x <= 0.34; x += 0.01) for (let y = 0.3; y <= 0.75; y += 0.01) most = Math.max(most, shaftWeight(x, y, a))
      expect(most).toBeLessThan(0.12)
    }
  })

  it('drift extremely slowly on their own clock (independent of scrolling)', () => {
    for (const x of SUNLIGHT.shafts) {
      expect(x.drift.period).toBeGreaterThanOrEqual(40)
      // the fastest sideways drift: a small fraction of the shaft's own width per second
      expect((x.drift.amp * 2 * Math.PI) / x.drift.period).toBeLessThan(0.004)
    }
  })

  it('cost nothing while off, and leave the approved picture untouched: only added, as a last step, while it is on', () => {
    // the backdrop and the surface seen from below (the two passes that show the water at Stage 3) each add it once,
    // as the last step before tone mapping, only while uSun > 0; the underwater picture itself is exactly as approved
    // (adding it there changed how the GPU compiled the approved expression: ±1 levels in a few Stage 2 pixels)
    for (const shader of [BACKDROP_SHADER.fragmentShader, WATER_SHADER.fragmentShader]) {
      const calls = shader.match(/^.*sunlight\(c, [^)]*\).*$/gm)!
      expect(calls).toHaveLength(1)
      expect(calls[0]).toMatch(/^\s*if \(uSun > 0\.0[^)]*\) c \+= sunlight\(/)
      expect(shader.slice(shader.indexOf(calls[0]))).toMatch(/^[^\n]*\n\s*(if \(uDebugView|gl_FragColor = vec4\(c, 1\.0\);)/)
      expect(shader).toContain('vec3 underwaterView(vec3 dir, float depth) {\n  return waterColor(dir, depth) * (1.0 + 0.55 * shafts(dir));\n}')
    }
  })
})
