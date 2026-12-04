// @vitest-environment node
import { NodeIO, type Node } from '@gltf-transform/core'
import { BufferAttribute, BufferGeometry, Matrix4, Vector3 } from 'three'
import { beforeAll, describe, expect, it } from 'vitest'
import { classifyLampFaces, LAMP_PART } from './headlights'
import { finishFor, INVERTED_NODES } from './materials'
import { PROP_SPIN_AXIS } from './wailord'

const GLB = 'public/models/wailord-web-clean.glb'
let nodes: Node[] = []
const byName = (name: string) => nodes.find((n) => n.getName() === name)
const worldAxis = (n: Node, local: Vector3) => local.clone().transformDirection(new Matrix4().fromArray(n.getWorldMatrix()))

beforeAll(async () => {
  nodes = (await new NodeIO().read(GLB)).getRoot().listNodes()
})

describe('wailord-web-clean.glb contract', () => {
  it('has the rigged parts the test page drives', () => {
    for (const name of ['WailordRoot', 'SensorRig', 'CameraTarget', 'headlight_L', 'headlight_R']) expect(byName(name), name).toBeDefined()
  })

  it('parents each propeller to its own thruster housing', () => {
    for (let i = 1; i <= 8; i++) expect(byName(`prop_${i}`)?.getParentNode()?.getName()).toBe(`thruster_${i}`)
  })

  it('keeps each stationary motor pod beside its propeller, never above it in the hierarchy', () => {
    for (let i = 1; i <= 8; i++) {
      expect(byName(`motor_pod_${i}`)?.getParentNode()?.getName(), `motor_pod_${i}`).toBe(`thruster_${i}`)
      expect(byName(`prop_${i}`)!.listChildren(), `prop_${i}`).toEqual([])
    }
  })

  it('spins every propeller about an axis that is vertical for 1-4 and horizontal for 5-8', () => {
    for (let i = 1; i <= 8; i++) {
      const axis = worldAxis(byName(`prop_${i}`)!, PROP_SPIN_AXIS)
      if (i <= 4) expect(Math.abs(axis.y), `prop_${i}`).toBeGreaterThan(0.99)
      else expect(Math.abs(axis.y), `prop_${i}`).toBeLessThan(0.05)
    }
  })

  it('has each propeller as a flat disc across its spin axis (the thin direction of the blades)', () => {
    for (let i = 1; i <= 8; i++) {
      const pos = byName(`prop_${i}`)!.getMesh()!.listPrimitives()[0].getAttribute('POSITION')!
      const spread = [0, 0, 0]
      const v = [0, 0, 0]
      for (let k = 0; k < pos.getCount(); k++) {
        pos.getElement(k, v)
        for (let a = 0; a < 3; a++) spread[a] += v[a] * v[a]
      }
      const axis = spread.indexOf(Math.min(...spread))
      expect(new Vector3().setComponent(axis, 1).equals(PROP_SPIN_AXIS), `prop_${i}`).toBe(true)
    }
  })

  it('has an explicit material group for every mesh node', () => {
    const unassigned = nodes.filter((n) => n.getMesh() && !finishFor(n.getName())).map((n) => n.getName())
    expect(unassigned).toEqual([])
  })

  it('lists exactly the inside-out meshes (negative signed volume) for double-sided drawing', () => {
    const inverted: string[] = []
    const a = [0, 0, 0], b = [0, 0, 0], c = [0, 0, 0]
    for (const n of nodes) {
      const prim = n.getMesh()?.listPrimitives()[0]
      if (!prim) continue
      const pos = prim.getAttribute('POSITION')!
      const idx = prim.getIndices()
      const tris = (idx ? idx.getCount() : pos.getCount()) / 3
      let vol = 0
      for (let f = 0; f < tris; f++) {
        pos.getElement(idx ? idx.getScalar(3 * f) : 3 * f, a)
        pos.getElement(idx ? idx.getScalar(3 * f + 1) : 3 * f + 1, b)
        pos.getElement(idx ? idx.getScalar(3 * f + 2) : 3 * f + 2, c)
        vol += a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])
      }
      if (vol < 0) inverted.push(n.getName())
    }
    expect([...INVERTED_NODES].sort()).toEqual(inverted.sort())
  })

  it('splits each real headlight into a frosted lens disc, a reflector bezel and a dark housing', () => {
    for (const name of ['headlight_L', 'headlight_R']) {
      const prim = byName(name)!.getMesh()!.listPrimitives()[0]
      const g = new BufferGeometry()
      g.setAttribute('position', new BufferAttribute(new Float32Array(prim.getAttribute('POSITION')!.getArray()!), 3))
      g.setIndex(new BufferAttribute(new Uint32Array(prim.getIndices()!.getArray()!), 1))
      const cls = classifyLampFaces(g)
      const count = (part: number) => cls.filter((c) => c === part).length
      const lens = count(LAMP_PART.lens), reflector = count(LAMP_PART.reflector), housing = count(LAMP_PART.housing)
      expect(lens, name).toBeGreaterThan(100)
      expect(reflector, name).toBeGreaterThan(100)
      expect(housing / cls.length, name).toBeGreaterThan(0.6) // most of the lamp is the finned body
    }
  })

  it('faces front (headlights) toward +X', () => {
    const lamp = new Vector3().fromArray(new Matrix4().fromArray(byName('headlight_L')!.getWorldMatrix()).elements, 12)
    expect(lamp.x).toBeGreaterThan(0.4)
  })
})
