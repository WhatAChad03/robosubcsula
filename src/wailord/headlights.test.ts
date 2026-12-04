import { BufferAttribute, BufferGeometry, Mesh, type MeshPhysicalMaterial, type MeshStandardMaterial, SRGBColorSpace } from 'three'
import { describe, expect, it } from 'vitest'
import { classifyLampFaces, createLampMaterials, LAMP_PART, splitHeadlight } from './headlights'

/** A lamp facing +X: front lens disc (r < 24 mm), bezel ring (24–38 mm) a little proud of it, a side wall, a back. */
function fakeLamp() {
  const p: number[] = []
  const tri = (a: number[], b: number[], c: number[]) => p.push(...a, ...b, ...c)
  const ring = (r0: number, r1: number, x: number) => {
    for (let k = 0; k < 16; k++) {
      const a0 = (k / 16) * Math.PI * 2, a1 = ((k + 1) / 16) * Math.PI * 2
      const P = (r: number, a: number) => [x, 0.01 + r * Math.cos(a), r * Math.sin(a)]
      // counter-clockwise seen from +X, so the face normal is +X
      if (r0 === 0) tri(P(0, 0), P(r1, a0), P(r1, a1))
      else { tri(P(r0, a0), P(r1, a0), P(r1, a1)); tri(P(r0, a0), P(r1, a1), P(r0, a1)) }
    }
  }
  ring(0, 0.024, 0.06) // lens
  ring(0.024, 0.038, 0.062) // bezel
  // side wall facing +Y (a housing fin) and a back face facing -X
  tri([0.0, 0.048, -0.01], [0.05, 0.048, 0.01], [0.05, 0.048, -0.01])
  tri([-0.01, 0.0, 0.0], [-0.01, 0.02, 0.0], [-0.01, 0.0, 0.02])
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3))
  g.computeVertexNormals()
  return g
}

describe('classifyLampFaces', () => {
  it('finds the front lens disc, the bezel ring (reflector) and the housing', () => {
    const cls = classifyLampFaces(fakeLamp())
    expect(Array.from(cls.slice(0, 16)).every((c) => c === LAMP_PART.lens)).toBe(true)
    expect(Array.from(cls.slice(16, 48)).every((c) => c === LAMP_PART.reflector)).toBe(true)
    expect(Array.from(cls.slice(48))).toEqual([LAMP_PART.housing, LAMP_PART.housing])
  })
})

describe('splitHeadlight', () => {
  it('gives one lamp three opaque materials instead of making the whole object glass', () => {
    const mesh = new Mesh(fakeLamp())
    splitHeadlight(mesh, createLampMaterials())
    const mats = mesh.material as MeshStandardMaterial[]
    expect(mats.map((m) => m.name)).toEqual(['lamp_housing_dark', 'lamp_reflector_metal', 'lamp_lens_smoked'])
    for (const m of mats) {
      expect(m.transparent).toBe(false)
      expect(m.opacity).toBe(1)
      expect((m as { transmission?: number }).transmission ?? 0).toBe(0)
      expect(m.emissiveIntensity).toBe(0) // lamps off
    }
    expect(mats[1].metalness).toBeGreaterThan(0.8)
    expect(mats[2].color.getHSL({ h: 0, s: 0, l: 0 }).l).toBeLessThan(0.35) // smoked, never white
    expect(mats[2].name).toBe('lamp_lens_smoked')
    const counts = mesh.geometry.groups.map((g) => g.count / 3)
    expect(counts).toEqual([2, 32, 16])
  })
})

describe('surface headlights (off)', () => {
  const [housing, reflector, lens] = createLampMaterials() as MeshPhysicalMaterial[]
  it('emit nothing', () => {
    for (const m of [housing, reflector, lens]) {
      expect(m.emissiveIntensity).toBe(0)
      expect(m.emissive.getHex()).toBe(0)
      expect(m.transmission ?? 0).toBe(0)
      expect(m.transparent).toBe(false)
    }
  })
  it('use a medium-dark smoked gray lens over a muted metallic reflector, not white', () => {
    const l = lens.color.getHSL({ h: 0, s: 0, l: 0 }, SRGBColorSpace).l // as seen on screen
    expect(l).toBeGreaterThan(0.15)
    expect(l).toBeLessThan(0.35)
    expect(lens.metalness).toBeGreaterThan(0.3) // the reflector showing through the smoked glass
    expect(lens.metalness).toBeLessThan(0.8)
    expect(lens.clearcoat).toBeGreaterThan(0.5) // the glass surface on top
  })
  it('keeps the outer rings metallic', () => {
    expect(reflector.metalness).toBeGreaterThan(0.8)
  })
})
