// @vitest-environment node
import { NodeIO } from '@gltf-transform/core'
import fs from 'fs'
import { Matrix4, Vector3 } from 'three'
import { beforeAll, describe, expect, it } from 'vitest'
import { WAILORD_URL } from '../../../wailord/wailord'
import { emptyWorld, lampLevels, stageWorld, stageWorlds } from './dive'

/**
 * The approved Hero → Stage 4 motion, locked: every stage's world pose and the sub's position, orientation and camera
 * along Hero → 2, 2 → 3 and 3 → 4 (up to and including the settled Stage 4) and the headlights, at both review sizes,
 * must match the approved values exactly. The fixture was written from the approved build (LOCK_WRITE=1 rewrites it —
 * only ever on purpose). Its last two columns held the old per-part springs' target progress, which no longer exists
 * (everything is drawn from the one visual progress): only the motion and headlight columns are compared.
 */
const FIXTURE = 'src/pages/home/scene/__fixtures__/heroToStage4.json'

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
    const rows: number[][] = worlds.slice(0, 4).map((s) => [-1, s.sub.x, s.sub.y, s.sub.z, s.q.x, s.q.y, s.q.z, s.q.w, s.camY, s.pitch, s.fov])
    for (let i = 0; i <= 300; i++) {
      const p = (i / 300) * 0.75
      const t = stageWorld(worlds, p, emptyWorld())
      const l = lampLevels(p)
      rows.push([p, t.sub.x, t.sub.y, t.sub.z, t.q.x, t.q.y, t.q.z, t.q.w, t.camY, t.pitch, t.fov, l.lens, l.beams])
    }
    out[`${w}x${h}`] = rows
  }
  return out
}

describe('the approved Hero → Stage 4 motion', () => {
  it('is unchanged: every stage and every transition up to the settled Stage 4', () => {
    const now = sample()
    if (process.env.LOCK_WRITE === '1') {
      fs.mkdirSync('src/pages/home/scene/__fixtures__', { recursive: true })
      fs.writeFileSync(FIXTURE, JSON.stringify(now))
    }
    const locked = JSON.parse(fs.readFileSync(FIXTURE, 'utf8')) as Record<string, number[][]>
    for (const size of Object.keys(locked)) {
      locked[size].forEach((row, i) => now[size][i].forEach((v, j) => expect(Math.abs(row[j] - v), `${size} row ${i} col ${j}`).toBeLessThan(1e-9)))
    }
  })
})
