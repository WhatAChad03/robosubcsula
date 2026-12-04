/**
 * Whether a drawn frame is the complete scene, so the page may show the canvas (and fade the loading picture away).
 * Each condition is measured by the scene for the frame it has just drawn (see WaterScene.checkFirstFrame):
 * - `ready`: the GLB loaded, its parts finished and added to the sub, every shader compiled (compileAsync) and the
 *   pixel ratio chosen; nothing is drawn before that
 * - `subParts`: the sub's meshes are in the scene, and `subInView`: placed where the frame's progress puts it, in view
 * - `glError` / `contextLost`: the frame was drawn without a GL error, on a live context
 * - `lit`: of the pixels read back from it, how many are a picture rather than a cleared (black) buffer
 * The page is told only after the frame has been presented (two animation frames later).
 */
export interface FrameCheck {
  ready: boolean
  subParts: number
  subInView: boolean
  glError: number
  contextLost: boolean
  lit: number
}

/** Pixels read back from the first frame (fractions of the drawing buffer), and how many must be lit. */
export const FIRST_FRAME_SAMPLES = [[0.1, 0.9], [0.5, 0.5], [0.2, 0.2]] as const
export const FIRST_FRAME_LIT = 2

export function frameComplete(c: FrameCheck) {
  return c.ready && c.subParts > 0 && c.subInView && c.glError === 0 && !c.contextLost && c.lit >= FIRST_FRAME_LIT
}
