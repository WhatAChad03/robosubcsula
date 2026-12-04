import fs from 'fs'
import path from 'path'
import { describe, expect, it } from 'vitest'
import * as copy from '../../content/copy'
import { MOTIONS, PARTS, SPECS, THRUSTERS, thrusterRoles, VEHICLE_MEDIA } from './vehicle'

describe('the Vehicle page data', () => {
  it('has the eight thrusters of the model: 1–4 pointing down, 5–8 level and angled about 30° off the long axis', () => {
    expect(THRUSTERS.map((t) => t.id)).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
    for (const t of THRUSTERS.slice(0, 4)) expect(Math.abs(t.axis[1]), `t${t.id}`).toBeGreaterThan(0.99)
    for (const t of THRUSTERS.slice(4)) {
      expect(Math.abs(t.axis[1]), `t${t.id}`).toBeLessThan(0.05)
      const deg = (Math.atan2(Math.abs(t.axis[2]), Math.abs(t.axis[0])) * 180) / Math.PI
      expect(deg, `t${t.id}`).toBeGreaterThan(27)
      expect(deg, `t${t.id}`).toBeLessThan(33)
    }
    // the copy's count agrees with the model
    expect(copy.CHAPTERS.find((c) => c.id === 'team')!.stats!.find((s) => s.label === 'Thrusters')!.value).toBe('08')
  })

  it('works out from the geometry which thrusters a motion uses, and which way each pushes', () => {
    const roles = (m: Parameters<typeof thrusterRoles>[0]) => thrusterRoles(m).map((r) => r.sign)
    // the vertical four lift, pitch and roll; the angled four move it along, across and around
    expect(roles('heave')).toEqual([1, 1, 1, 1, 0, 0, 0, 0])
    expect(roles('surge')).toEqual([0, 0, 0, 0, 1, 1, 1, 1])
    // pitch: front pair against rear pair; roll: one side against the other
    expect(roles('pitch')).toEqual([1, 1, -1, -1, 0, 0, 0, 0])
    expect(roles('roll')).toEqual([-1, 1, -1, 1, 0, 0, 0, 0])
    // sway: each angled thruster by the side it leans toward (two each way); yaw: one side against the other
    const sway = roles('sway').slice(4)
    expect(sway.filter((s) => s === 1)).toHaveLength(2)
    expect(sway.filter((s) => s === -1)).toHaveLength(2)
    expect(roles('yaw')).toEqual([0, 0, 0, 0, 1, -1, 1, -1])
    // the cases drawn, checked against where the thrusters are (front is +x, the right side +z): yaw shown turning
    // left (right side pushes forward, left side back); roll shown rolling right (right side down); sway to the right
    const side = (id: number) => (THRUSTERS[id - 1].pos[2] > 0 ? 'right' : 'left')
    for (const r of thrusterRoles('yaw').filter((r) => r.sign !== 0)) expect(r.sign, `t${r.id}`).toBe(side(r.id) === 'right' ? 1 : -1)
    for (const r of thrusterRoles('roll').filter((r) => r.sign !== 0)) expect(r.sign, `t${r.id}`).toBe(side(r.id) === 'right' ? -1 : 1)
    for (const r of thrusterRoles('pitch').filter((r) => r.sign !== 0)) expect(r.sign, `t${r.id}`).toBe(THRUSTERS[r.id - 1].pos[0] > 0 ? 1 : -1)
    for (const r of thrusterRoles('sway').filter((r) => r.sign !== 0)) expect(r.sign * THRUSTERS[r.id - 1].axis[2], `t${r.id}`).toBeGreaterThan(0)
    expect(MOTIONS.map((m) => m.shown)).toEqual(['Forward', 'To the right', 'Turning left', 'Up', 'Nose up', 'Rolling right'])
    // each explanation names the side or end that does the work, as the roles say
    const ex = Object.fromEntries(MOTIONS.map((m) => [m.id, m.explain]))
    expect(ex.yaw).toMatch(/right.*forward.*left.*back/i)
    expect(ex.pitch).toMatch(/front.*up.*rear.*down/i)
    expect(ex.roll).toMatch(/left.*up.*right.*down/i)
    for (const m of MOTIONS) expect(m.explain.length, m.id).toBeLessThan(170)
    // every motion uses a whole group of four
    for (const m of MOTIONS) expect(thrusterRoles(m.id).filter((r) => r.sign !== 0), m.id).toHaveLength(4)
  })

  it('keeps to the counts the CAD render and the photo agree on: no type, sealing or system tallies', () => {
    expect(SPECS.map((s) => [s.label, s.value])).toEqual([['Thrusters', '8'], ['Pressure housings', '3'], ['Bulkheads', '4']])
    const said = SPECS.flatMap((s) => [s.label, s.value, s.detail ?? '']).join(' ')
    expect(said).not.toMatch(/sealed|core systems|°/i)
  })

  it('specifies only what the project confirms, and every value is short enough to read at a glance', () => {
    const said = SPECS.flatMap((s) => [s.label, s.value, s.detail ?? '']).join(' ')
    expect(said).not.toMatch(/\b(kg|lb|meters?|m\/s|mph|knots?|depth rating|hours?|minutes?|TODO|TBD)\b/i)
    for (const s of SPECS) expect(s.value.length, s.label).toBeLessThanOrEqual(28)
    expect(SPECS.find((s) => s.label === 'Thrusters')!.value).toBe('8')
  })

  it('names each part on its own highlight, with the pictures in the site\'s files', () => {
    expect(PARTS).toHaveLength(5)
    for (const p of PARTS) {
      expect(p.at[0]).toBeGreaterThan(0)
      expect(p.at[0]).toBeLessThan(1)
      expect(p.at[1]).toBeGreaterThan(0)
      expect(p.at[1]).toBeLessThan(1)
      expect(fs.existsSync(path.resolve(__dirname, '../../../public', p.highlight.slice(1))), p.highlight).toBe(true)
    }
    for (const m of Object.values(VEHICLE_MEDIA)) expect(fs.existsSync(path.resolve(__dirname, '../../../public', m.src.slice(1))), m.src).toBe(true)
  })
})
