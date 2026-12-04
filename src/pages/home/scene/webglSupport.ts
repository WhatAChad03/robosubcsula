/**
 * Whether this browser can run the realtime scene: three.js draws with WebGL 2 only (WebGL 1 alone is not enough).
 * The probe's context is released at once, so it does not count against the browser's limit of live contexts.
 */
export function supportsWebGL2(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2')
    if (!gl) return false
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    return true
  } catch {
    return false
  }
}
