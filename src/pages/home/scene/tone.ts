import { Color, Matrix3, Vector3 } from 'three'

/**
 * three.js's ACESFilmicToneMapping, and its inverse. The sky, the water and the underwater fog are shaded in the
 * same HDR space as the sub and tone-mapped with it; their palette is chosen as on-screen colours and brought back
 * into HDR here, so what is drawn matches the chosen colour at exposure 1.
 */

// GLSL mat3 columns, as in three's tonemapping_pars_fragment
const IN = new Matrix3().set(0.59719, 0.35458, 0.04823, 0.076, 0.90834, 0.01566, 0.0284, 0.13383, 0.83777)
const OUT = new Matrix3().set(1.60475, -0.53108, -0.07367, -0.10208, 1.10813, -0.00605, -0.00327, -0.07276, 1.07602)
const IN_INV = IN.clone().invert()
const OUT_INV = OUT.clone().invert()

const fit = (v: number) => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081)

/** The positive root of fit(v) = z. */
function fitInverse(z: number) {
  const zc = Math.min(Math.max(z, 0), 1.0)
  const a = 1 - 0.983729 * zc
  const b = 0.0245786 - 0.432951 * zc
  const c = -(0.000090537 + 0.238081 * zc)
  return (-b + Math.sqrt(b * b - 4 * a * c)) / (2 * a)
}

/** Linear HDR → linear display, as the renderer does it (before the sRGB encode). */
export function aces(hdr: Color, exposure = 1) {
  const v = new Vector3(hdr.r, hdr.g, hdr.b).multiplyScalar(exposure / 0.6).applyMatrix3(IN)
  v.set(fit(v.x), fit(v.y), fit(v.z)).applyMatrix3(OUT)
  const c = (x: number) => Math.min(1, Math.max(0, x))
  return new Color(c(v.x), c(v.y), c(v.z))
}

/** The HDR colour that tone-maps (at exposure 1) to the on-screen colour `hex`. */
export function hdrFor(hex: string) {
  const target = new Color(hex) // linear display
  const u = new Vector3(target.r, target.g, target.b).applyMatrix3(OUT_INV)
  u.set(fitInverse(u.x), fitInverse(u.y), fitInverse(u.z)).applyMatrix3(IN_INV).multiplyScalar(0.6)
  return new Color(Math.max(0, u.x), Math.max(0, u.y), Math.max(0, u.z))
}
