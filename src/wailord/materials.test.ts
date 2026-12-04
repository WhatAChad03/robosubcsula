import { DoubleSide, FrontSide, Group, Mesh, type MeshPhysicalMaterial, type MeshStandardMaterial } from 'three'
import { describe, expect, it } from 'vitest'
import { applyWailordMaterials, createDiveMaterials, createWailordMaterials, finishFor, INVERTED_NODES, MATERIAL_GROUPS } from './materials'

describe('finishFor (explicit node-name material groups)', () => {
  it('maps the inspected Tripo parts to frame, cylinder, rod and hardware groups', () => {
    expect(finishFor('tripo_part_15')).toBe('frame')
    expect(finishFor('tripo_part_19')).toBe('frame')
    expect(finishFor('tripo_part_10')).toBe('cylinder')
    expect(finishFor('tripo_part_22')).toBe('cylinder')
    expect(finishFor('tripo_part_2')).toBe('rod')
    expect(finishFor('tripo_part_26')).toBe('rod')
    expect(finishFor('tripo_part_33')).toBe('hardware')
  })
  it('gives thrusters, motor pods and propellers the matte black, and splits the headlights', () => {
    for (const n of ['thruster_4', 'motor_pod_7', 'prop_1']) expect(finishFor(n)).toBe('thruster')
    expect(finishFor('headlight_mount_L')).toBe('headlightMount')
    expect(finishFor('headlight_R')).toBe('lens')
  })
  it('does not guess for unknown nodes, and never lists a node in two groups', () => {
    expect(finishFor('tripo_part_99')).toBeUndefined()
    const all = Object.values(MATERIAL_GROUPS).flat()
    expect(new Set(all).size).toBe(all.length)
  })
})

describe('createWailordMaterials', () => {
  const m = createWailordMaterials()
  const std = (k: keyof typeof m) => m[k] as MeshStandardMaterial
  it('uses the specified finishes', () => {
    expect(std('frame').color.getHexString()).toBe('79a6c5')
    expect([std('frame').metalness, std('frame').roughness]).toEqual([0.45, 0.4])
    expect(std('cylinder').color.getHexString()).toBe('c8cccd')
    expect([std('cylinder').metalness, std('cylinder').roughness]).toEqual([0.7, 0.32])
    expect(std('rod').color.getHexString()).toBe('252a2e')
    expect(std('thruster').color.getHexString()).toBe('111418')
    expect(std('headlightMount').color.getHSL({ h: 0, s: 0, l: 0 }).l).toBeLessThan(0.1)
  })
  it('makes the lenses clear glass with the lights off', () => {
    const lens = m.lens as MeshPhysicalMaterial
    expect(lens.transparent).toBe(true)
    expect(lens.opacity).toBeLessThan(0.5)
    expect(lens.emissive.getHex()).toBe(0)
    expect(lens.transmission).toBe(0) // no extra transmission render pass
  })
})

describe('applyWailordMaterials', () => {
  it('draws both sides only on the inside-out meshes', () => {
    const root = new Group()
    for (const name of ['tripo_part_4', 'tripo_part_11', 'headlight_mount_R', 'headlight_mount_L']) {
      const mesh = new Mesh()
      mesh.name = name
      root.add(mesh)
    }
    applyWailordMaterials(root, createWailordMaterials())
    const side = (n: string) => ((root.getObjectByName(n) as Mesh).material as MeshStandardMaterial).side
    expect(side('tripo_part_4')).toBe(DoubleSide)
    expect(side('headlight_mount_R')).toBe(DoubleSide)
    expect(side('tripo_part_11')).toBe(FrontSide)
    expect(side('headlight_mount_L')).toBe(FrontSide)
    expect(INVERTED_NODES).toContain('tripo_part_4')
  })
})

describe('createDiveMaterials (less plastic than the base finishes)', () => {
  const home = createWailordMaterials()
  const j = createDiveMaterials()
  const std = (m: unknown) => m as MeshStandardMaterial
  it('makes the aluminum less mirror-like', () => {
    expect(std(j.cylinder).roughness).toBeGreaterThan(std(home.cylinder).roughness)
    expect(std(j.cylinder).metalness).toBeLessThan(std(home.cylinder).metalness)
  })
  it('makes the blue frame slightly darker and rougher', () => {
    const l = (m: unknown) => std(m).color.getHSL({ h: 0, s: 0, l: 0 }).l
    expect(l(j.frame)).toBeLessThan(l(home.frame))
    expect(l(home.frame) - l(j.frame)).toBeLessThan(0.12) // slightly
    expect(std(j.frame).roughness).toBeGreaterThan(std(home.frame).roughness)
  })
  it('leaves the base finishes as they were', () => {
    expect(std(home.frame).color.getHexString()).toBe('79a6c5')
    expect(std(home.cylinder).roughness).toBe(0.32)
  })
})
