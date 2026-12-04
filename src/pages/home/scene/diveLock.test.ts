// @vitest-environment node
import { NodeIO } from '@gltf-transform/core'
import fs from 'fs'
import { Matrix4, Vector3 } from 'three'
import { beforeAll, describe, expect, it } from 'vitest'
import { WAILORD_URL } from '../../../wailord/wailord'
import { diveCurves, emptyWorld, stageWorld, stageWorlds, surfaceShare } from './dive'

/**
 * The approved Hero → Stage 2 movement, locked: the sub's position and orientation and the camera's height, pitch and
 * field of view along the whole move, at both review sizes, must match the approved values exactly. The fixture was
 * written from the approved build (LOCK_WRITE=1 rewrites it — only ever on purpose).
 */
const FIXTURE = 'src/pages/home/scene/__fixtures__/heroToStage2.json'

let points: Vector3[] = []
beforeAll(async () => {
  const doc = await new NodeIO().read(`public${WAILORD_URL}`)
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh()
    if (!mesh) continue
    const m = new Matrix4().fromArray(node.getWorldMatrix())
    for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute('POSITION')!
      const step = Math.max(1, Math.floor(pos.getCount() / 120))
      const e: number[] = []
      for (let i = 0; i < pos.getCount(); i += step) points.push(new Vector3(...(pos.getElement(i, e) as [number, number, number])).applyMatrix4(m))
    }
  }
})

function sample() {
  const out: Record<string, number[][]> = {}
  for (const [w, h] of [[1440, 900], [1920, 1080]]) {
    const worlds = stageWorlds(points, w, h)
    const rows: number[][] = []
    for (let i = 0; i <= 100; i++) {
      const p = (i / 100) * 0.25
      const t = stageWorld(worlds, p, emptyWorld())
      const c = diveCurves(p * 4)
      rows.push([p, t.sub.x, t.sub.y, t.sub.z, t.q.x, t.q.y, t.q.z, t.q.w, t.camY, t.pitch, t.fov, c.move, c.cam, c.tilt, surfaceShare(p)])
    }
    out[`${w}x${h}`] = rows
  }
  return out
}

describe('the approved Hero → Stage 2 movement', () => {
  it('is unchanged: position, rotation, camera and timing match the approved values', () => {
    const now = sample()
    if (process.env.LOCK_WRITE === '1') {
      fs.mkdirSync('src/pages/home/scene/__fixtures__', { recursive: true })
      fs.writeFileSync(FIXTURE, JSON.stringify(now))
    }
    const locked = JSON.parse(fs.readFileSync(FIXTURE, 'utf8')) as Record<string, number[][]>
    for (const size of Object.keys(locked)) {
      locked[size].forEach((row, i) => row.forEach((v, j) => expect(Math.abs(now[size][i][j] - v), `${size} row ${i} col ${j}`).toBeLessThan(1e-9)))
    }
  })
})
