import { afterEach, describe, expect, it, vi } from 'vitest'
import { supportsWebGL2 } from './webglSupport'

afterEach(() => vi.restoreAllMocks())

describe('supportsWebGL2', () => {
  it('is true only when a WebGL 2 context can be created, and frees the probe context', () => {
    const lose = vi.fn()
    const asked: string[] = []
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(((kind: string) => {
      asked.push(kind)
      return kind === 'webgl2' ? { getExtension: (n: string) => (n === 'WEBGL_lose_context' ? { loseContext: lose } : null) } : null
    }) as unknown as typeof HTMLCanvasElement.prototype.getContext)
    expect(supportsWebGL2()).toBe(true)
    expect(asked).toEqual(['webgl2'])
    expect(lose).toHaveBeenCalledOnce()
  })

  it('is false without WebGL 2 (WebGL 1 alone is not enough for the scene), or when asking throws', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(((kind: string) => (kind === 'webgl' ? {} : null)) as unknown as typeof HTMLCanvasElement.prototype.getContext)
    expect(supportsWebGL2()).toBe(false)
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => { throw new Error('blocked') })
    expect(supportsWebGL2()).toBe(false)
  })
})
