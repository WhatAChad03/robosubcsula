import { Color, DoubleSide, type Material, type Mesh, MeshPhysicalMaterial, MeshStandardMaterial, type Object3D } from 'three'

/**
 * Homepage finishes for the untextured Wailord GLB, assigned by explicit node name. The groups come from
 * highlighting every node of wailord-web-clean.glb in Blender (model.test.ts fails if a mesh node
 * is left out). Bolts are moulded into the frame plates, so they take the frame finish.
 */
export const MATERIAL_GROUPS = {
  /** the four bulkhead frames and the two lower brackets under the front thrusters */
  frame: ['tripo_part_0', 'tripo_part_15', 'tripo_part_16', 'tripo_part_17', 'tripo_part_19', 'tripo_part_20'],
  /** the three pressure cylinders and their end caps (22 is the bolted front cap) */
  cylinder: ['tripo_part_4', 'tripo_part_10', 'tripo_part_11', 'tripo_part_14', 'tripo_part_22'],
  /** the long rods; 2, 21 and 23 carry their clamps as part of the same mesh */
  rod: ['tripo_part_2', 'tripo_part_21', 'tripo_part_23', 'tripo_part_24', 'tripo_part_25', 'tripo_part_26'],
  /** rod-end fittings sticking out past the end frames */
  hardware: ['tripo_part_27', 'tripo_part_28', 'tripo_part_29', 'tripo_part_30', 'tripo_part_31', 'tripo_part_33'],
  headlightMount: ['headlight_mount_L', 'headlight_mount_R'],
  lens: ['headlight_L', 'headlight_R'],
} as const

export type Finish = keyof typeof MATERIAL_GROUPS | 'thruster'

/**
 * Meshes whose faces all wind inward (negative signed volume): with normal back-face culling their outside
 * disappears. Only these draw both sides; flipping their normals in Blender would let this list go.
 */
export const INVERTED_NODES: readonly string[] = [
  'tripo_part_2', 'tripo_part_4', 'tripo_part_10', 'tripo_part_21', 'tripo_part_22', 'tripo_part_23', 'tripo_part_24',
  'tripo_part_25', 'tripo_part_27', 'tripo_part_28', 'tripo_part_30', 'tripo_part_31', 'tripo_part_33', 'headlight_mount_R',
]

const BY_NAME = new Map<string, Finish>(
  Object.entries(MATERIAL_GROUPS).flatMap(([finish, names]) => names.map((n) => [n, finish as Finish] as const)),
)

export function finishFor(name: string): Finish | undefined {
  if (/^(thruster|motor_pod|prop)_[1-8]$/.test(name)) return 'thruster'
  return BY_NAME.get(name)
}

export function createWailordMaterials(): Record<Finish, Material> {
  return {
    frame: new MeshStandardMaterial({ name: 'frame_powder_blue', color: '#79a6c5', metalness: 0.45, roughness: 0.4 }),
    cylinder: new MeshStandardMaterial({ name: 'cylinder_satin_aluminum', color: '#c8cccd', metalness: 0.7, roughness: 0.32 }),
    rod: new MeshStandardMaterial({ name: 'rod_carbon', color: '#252a2e', metalness: 0.2, roughness: 0.42 }),
    hardware: new MeshStandardMaterial({ name: 'hardware_muted_steel', color: '#8a9096', metalness: 0.8, roughness: 0.45 }),
    thruster: new MeshStandardMaterial({ name: 'thruster_matte_black', color: '#111418', metalness: 0.1, roughness: 0.78 }),
    headlightMount: new MeshStandardMaterial({ name: 'headlight_mount_black', color: '#15181b', metalness: 0.25, roughness: 0.6 }),
    // clear glass with the lamps off; plain alpha, since transmission would re-render the whole sub every frame
    lens: new MeshPhysicalMaterial({
      name: 'headlight_lens_glass', color: '#f2f7fb', metalness: 0, roughness: 0.05, emissive: new Color(0),
      transparent: true, opacity: 0.35, clearcoat: 1, clearcoatRoughness: 0.03, depthWrite: false,
    }),
  }
}

/**
 * The finishes the homepage dive uses: the base finishes above, tuned so the sub reads less plastic under the water's
 * lighting (satin rather than mirror aluminum, a slightly darker, rougher powder coat). Fresh instances, so the base
 * finishes (also used by tools/vehicle-renders) are untouched.
 */
export function createDiveMaterials(): Record<Finish, Material> {
  const m = createWailordMaterials()
  const cylinder = m.cylinder as MeshStandardMaterial
  cylinder.metalness = 0.55
  cylinder.roughness = 0.46
  const frame = m.frame as MeshStandardMaterial
  frame.color.set('#6c97b6')
  frame.roughness = 0.55
  return m
}

export function applyWailordMaterials(root: Object3D, mats: Record<Finish, Material>) {
  const doubleSided = new Map<Finish, Material>()
  root.traverse((o) => {
    const mesh = o as Mesh
    if (!mesh.isMesh) return
    const finish = finishFor(mesh.name)
    if (!finish) {
      console.warn(`No material group for mesh "${mesh.name}"; using the frame finish.`)
    }
    const f = finish ?? 'frame'
    if (!INVERTED_NODES.includes(mesh.name)) {
      mesh.material = mats[f]
      return
    }
    let m = doubleSided.get(f)
    if (!m) {
      m = mats[f].clone()
      m.side = DoubleSide
      doubleSided.set(f, m)
    }
    mesh.material = m
  })
}
