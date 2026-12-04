import { Group, Mesh, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { findRig, PROP_SPEED, PROP_SPIN_AXIS, partKind, spinProps, WAILORD_URL } from './wailord'

describe('test page settings', () => {
  it('loads the clean-propeller model and spins it at 10 rad/s', () => {
    expect(WAILORD_URL).toBe('/models/wailord-web-clean.glb')
    expect(PROP_SPEED).toBe(10)
  })
})

describe('partKind (which look each part gets)', () => {
  it('gives thrusters and their propellers the charcoal finish', () => {
    expect(partKind('thruster_3')).toBe('thruster')
    expect(partKind('prop_7')).toBe('thruster')
  })
  it('gives only the lamps glass, not their mounts', () => {
    expect(partKind('headlight_L')).toBe('headlight')
    expect(partKind('headlight_R')).toBe('headlight')
    expect(partKind('headlight_mount_L')).toBe('body')
  })
  it('treats everything else as the silver body', () => {
    expect(partKind('tripo_part_22')).toBe('body')
  })
})

function fakeSub() {
  const root = new Group()
  for (let i = 1; i <= 8; i++) {
    const housing = new Mesh(); housing.name = `thruster_${i}`
    const prop = new Mesh(); prop.name = `prop_${i}`
    housing.add(prop); root.add(housing)
  }
  return root
}

describe('findRig', () => {
  it('finds all eight propellers and housings and reports what is missing', () => {
    const root = fakeSub()
    const rig = findRig(root)
    expect(rig.props).toHaveLength(8)
    expect(rig.missing).toEqual([])
    root.getObjectByName('prop_5')!.removeFromParent()
    expect(findRig(root).missing).toEqual(['prop_5'])
  })
})

describe('spinProps', () => {
  it('turns each propeller about its local spin axis by speed × delta and leaves housings alone', () => {
    const root = fakeSub()
    const rig = findRig(root)
    spinProps(rig.props, 0.05, 40) // 2 rad in one normal-length frame
    const prop = rig.props[0]
    const turned = new Vector3(1, 0, 0).applyQuaternion(prop.quaternion)
    expect(turned.angleTo(new Vector3(1, 0, 0))).toBeCloseTo(2, 5)
    expect(new Vector3().copy(PROP_SPIN_AXIS).applyQuaternion(prop.quaternion).angleTo(PROP_SPIN_AXIS)).toBeCloseTo(0, 6)
    for (const h of rig.thrusters) expect(h.quaternion.angleTo(h.quaternion.clone().identity())).toBe(0)
  })
  it('caps a huge frame delta (e.g. a background tab) so propellers do not jump', () => {
    const rig = findRig(fakeSub())
    spinProps(rig.props, 10, 4)
    expect(new Vector3(1, 0, 0).applyQuaternion(rig.props[0].quaternion).angleTo(new Vector3(1, 0, 0))).toBeCloseTo(0.4, 5)
  })
})
