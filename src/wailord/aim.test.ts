import { describe, expect, it } from 'vitest'
import { aimAngles, AIM_LIMITS } from './aim'

const deg = (r: number) => (r * 180) / Math.PI

describe('aimAngles (lamp swivel toward the cursor, in the lamp’s parent space; +X is straight ahead)', () => {
  it('rests straight ahead when the target is dead ahead or undefined', () => {
    expect(aimAngles({ x: 1, y: 0, z: 0 })).toEqual({ yaw: 0, pitch: 0 })
    expect(aimAngles({ x: 0, y: 0, z: 0 })).toEqual({ yaw: 0, pitch: 0 })
  })
  it('yaws about +Y toward a target on the -Z side and pitches up toward a raised target, within small limits', () => {
    const a = aimAngles({ x: 1, y: 0, z: -0.05 })
    expect(deg(a.yaw)).toBeCloseTo(deg(Math.atan2(0.05, 1)), 5)
    const b = aimAngles({ x: 1, y: 0.05, z: 0 })
    expect(deg(b.pitch)).toBeCloseTo(deg(Math.atan2(0.05, 1)), 5)
  })
  it('clamps big angles so the aim stays subtle', () => {
    const a = aimAngles({ x: 1, y: 3, z: 3 })
    expect(a.yaw).toBeCloseTo(-AIM_LIMITS.yaw, 6)
    expect(a.pitch).toBeCloseTo(AIM_LIMITS.pitch, 6)
    expect(deg(AIM_LIMITS.yaw)).toBeLessThanOrEqual(12)
    expect(deg(AIM_LIMITS.pitch)).toBeLessThanOrEqual(8)
  })
})
