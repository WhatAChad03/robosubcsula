import { BufferAttribute, type BufferGeometry, type Material, type Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Vector3 } from 'three'

/**
 * The imported headlight_L / headlight_R are single meshes (finned housing, bolted bezel, flat front lens, bracket).
 * Instead of turning the whole object into glass, split its faces into three opaque parts by where they sit:
 * front-facing faces on the lamp's front plane are the lens (inner disc) or the bezel reflector ring; the rest is
 * housing. Lights stay off; Stage 4 will add separate emissive discs and SpotLights.
 */
export const LAMP_PART = { housing: 0, reflector: 1, lens: 2 } as const

const FRONT_BAND = 0.008 // m behind the front-most point that still counts as the lamp's front plane
const LENS_FRACTION = 0.64 // lens radius / bezel outer radius (measured: ~24 mm of ~37.5 mm)

export function classifyLampFaces(geometry: BufferGeometry): Uint8Array {
  const pos = geometry.getAttribute('position')
  const index = geometry.getIndex()
  const faces = (index ? index.count : pos.count) / 3
  const vi = (f: number, k: number) => (index ? index.getX(3 * f + k) : 3 * f + k)
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), n = new Vector3(), e = new Vector3()

  let maxX = -Infinity
  for (let i = 0; i < pos.count; i++) maxX = Math.max(maxX, pos.getX(i))

  const front = new Uint8Array(faces)
  const cen = new Float32Array(faces * 3)
  const box = { y0: Infinity, y1: -Infinity, z0: Infinity, z1: -Infinity }
  for (let f = 0; f < faces; f++) {
    a.fromBufferAttribute(pos, vi(f, 0))
    b.fromBufferAttribute(pos, vi(f, 1))
    c.fromBufferAttribute(pos, vi(f, 2))
    n.subVectors(b, a).cross(e.subVectors(c, a)).normalize()
    const cx = (a.x + b.x + c.x) / 3
    cen[3 * f] = cx
    cen[3 * f + 1] = (a.y + b.y + c.y) / 3
    cen[3 * f + 2] = (a.z + b.z + c.z) / 3
    if (n.x > 0.85 && cx > maxX - FRONT_BAND) {
      front[f] = 1
      for (const v of [a, b, c]) {
        box.y0 = Math.min(box.y0, v.y); box.y1 = Math.max(box.y1, v.y)
        box.z0 = Math.min(box.z0, v.z); box.z1 = Math.max(box.z1, v.z)
      }
    }
  }
  const cy = (box.y0 + box.y1) / 2
  const cz = (box.z0 + box.z1) / 2
  const lensR = LENS_FRACTION * Math.max(box.y1 - box.y0, box.z1 - box.z0) / 2

  const out = new Uint8Array(faces)
  for (let f = 0; f < faces; f++) {
    if (!front[f]) continue
    const r = Math.hypot(cen[3 * f + 1] - cy, cen[3 * f + 2] - cz)
    out[f] = r < lensR ? LAMP_PART.lens : LAMP_PART.reflector
  }
  return out
}

/** Emissive and light intensity of the lamps at the surface: off. They only come on later (Stage 4). */
export const LAMPS_OFF = { emissiveIntensity: 0, lightIntensity: 0 }

/**
 * Surface (lights off) look: dark housing, metallic bezel ring, and a medium-dark smoked lens that reads as glass
 * (clearcoat) over a muted metal reflector (partial metalness). All opaque, no transmission, nothing emissive.
 */
export function createLampMaterials(): Material[] {
  const off = { emissive: 0x000000, emissiveIntensity: LAMPS_OFF.emissiveIntensity }
  return [
    new MeshStandardMaterial({ name: 'lamp_housing_dark', color: '#1b1e21', metalness: 0.35, roughness: 0.55, ...off }),
    new MeshStandardMaterial({ name: 'lamp_reflector_metal', color: '#d6dadd', metalness: 0.95, roughness: 0.18, ...off }),
    new MeshPhysicalMaterial({
      name: 'lamp_lens_smoked', color: '#43484d', metalness: 0.55, roughness: 0.3,
      clearcoat: 1, clearcoatRoughness: 0.06, transmission: 0, ...off,
    }),
  ]
}

/** Reorders the lamp's triangles into housing / reflector / lens groups and gives each its own material. */
export function splitHeadlight(mesh: Mesh, materials: Material[]) {
  const src = mesh.geometry
  const cls = classifyLampFaces(src)
  const index = src.getIndex()
  const faces = cls.length
  const order: number[] = []
  const groups: Array<[number, number]> = []
  for (const part of [LAMP_PART.housing, LAMP_PART.reflector, LAMP_PART.lens]) {
    const start = order.length
    for (let f = 0; f < faces; f++) {
      if (cls[f] !== part) continue
      for (let k = 0; k < 3; k++) order.push(index ? index.getX(3 * f + k) : 3 * f + k)
    }
    groups.push([start, order.length - start])
  }
  const geometry = src.clone()
  const big = src.getAttribute('position').count > 65535
  geometry.setIndex(new BufferAttribute(big ? new Uint32Array(order) : new Uint16Array(order), 1))
  geometry.clearGroups()
  groups.forEach(([start, count], i) => geometry.addGroup(start, count, i))
  mesh.geometry = geometry
  mesh.material = materials
}
