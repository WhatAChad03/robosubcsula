import { type Object3D, Vector3 } from 'three'

export const WAILORD_URL = '/models/wailord-web-clean.glb'

/** Bounds of wailord-web-clean.glb (metres, glTF axes: +X front, +Y up). */
export const MODEL_BOX = { x: [-0.49, 0.49], y: [-0.169, 0.169], z: [-0.351, 0.351] } as const

/**
 * Propellers spin about their local Z axis in Blender. glTF export converts Z-up to Y-up for every node,
 * so in three.js that same axis is each propeller's local Y (verified against the Blender axes in
 * ./model.test.ts). Spinning about local Z here would tumble the fans end over end.
 */
export const PROP_SPIN_AXIS = new Vector3(0, 1, 0)
export const PROP_SPEED = 10 // rad/s
const MAX_DELTA = 0.1 // s: a long frame (background tab, hitch) must not make the fans jump

export type PartKind = 'thruster' | 'headlight' | 'body'

export function partKind(name: string): PartKind {
  if (/^(thruster|prop)_\d+$/.test(name)) return 'thruster'
  if (/^headlight_[LR]$/.test(name)) return 'headlight'
  return 'body'
}

export interface WailordRig {
  props: Object3D[]
  thrusters: Object3D[]
  missing: string[]
}

export function findRig(root: Object3D): WailordRig {
  const props: Object3D[] = []
  const thrusters: Object3D[] = []
  const missing: string[] = []
  for (let i = 1; i <= 8; i++) {
    const prop = root.getObjectByName(`prop_${i}`)
    const housing = root.getObjectByName(`thruster_${i}`)
    if (prop) props.push(prop)
    else missing.push(`prop_${i}`)
    if (housing) thrusters.push(housing)
    else missing.push(`thruster_${i}`)
  }
  return { props, thrusters, missing }
}

export function spinProps(props: Object3D[], delta: number, speed = PROP_SPEED) {
  const angle = speed * Math.min(delta, MAX_DELTA)
  for (const p of props) p.rotateOnAxis(PROP_SPIN_AXIS, angle)
}
