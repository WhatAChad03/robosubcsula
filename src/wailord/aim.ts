/** A point or direction in three.js space. */
export interface Point3 {
  x: number
  y: number
  z: number
}

/** How far the (switched-off) lamps may swivel toward the cursor: small, so it reads as a hint of life. */
export const AIM_LIMITS = { yaw: (10 * Math.PI) / 180, pitch: (6 * Math.PI) / 180 }

const clamp = (v: number, m: number) => Math.min(m, Math.max(-m, v))

/**
 * Yaw (about +Y) and pitch (about +Z) that turn a lamp's rest direction (+X) toward `dir`,
 * both given in the lamp's parent space, clamped to `limits`.
 */
export function aimAngles(dir: Point3, limits = AIM_LIMITS) {
  if (dir.x === 0 && dir.y === 0 && dir.z === 0) return { yaw: 0, pitch: 0 }
  return {
    yaw: clamp(Math.atan2(-dir.z, dir.x), limits.yaw) + 0, // + 0 turns -0 into 0
    pitch: clamp(Math.atan2(dir.y, Math.hypot(dir.x, dir.z)), limits.pitch) + 0,
  }
}
