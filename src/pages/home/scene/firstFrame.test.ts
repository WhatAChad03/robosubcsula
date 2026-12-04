import { describe, expect, it } from 'vitest'
import { FIRST_FRAME_LIT, frameComplete, type FrameCheck } from './firstFrame'

const complete: FrameCheck = { ready: true, subParts: 12, subInView: true, glError: 0, contextLost: false, lit: 3 }

describe('the first complete frame (when the loading picture may hand over to the canvas)', () => {
  it('is a frame drawn after loading, with the sub in it and in view, without a GL error, and a real picture', () => {
    expect(frameComplete(complete)).toBe(true)
    expect(frameComplete({ ...complete, lit: FIRST_FRAME_LIT })).toBe(true)
  })

  it('is never a frame before the model and the shaders are ready, or the water alone without the sub', () => {
    expect(frameComplete({ ...complete, ready: false })).toBe(false) // the renderer exists, the loop runs: not enough
    expect(frameComplete({ ...complete, subParts: 0 })).toBe(false) // the water drawn without the sub
    expect(frameComplete({ ...complete, subInView: false })).toBe(false) // the sub not yet placed where the frame shows
  })

  it('is never a failed, lost or blank frame', () => {
    expect(frameComplete({ ...complete, glError: 0x0502 })).toBe(false)
    expect(frameComplete({ ...complete, contextLost: true })).toBe(false)
    expect(frameComplete({ ...complete, lit: FIRST_FRAME_LIT - 1 })).toBe(false) // a cleared buffer
  })
})
