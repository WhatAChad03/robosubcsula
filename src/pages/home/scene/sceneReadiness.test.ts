import fs from 'fs'
import path from 'path'
import { describe, expect, it } from 'vitest'

// The scene itself needs WebGL (not in jsdom): its loading order is checked in its source, its rule in ./firstFrame.
const src = fs.readFileSync(path.resolve(__dirname, 'waterScene.ts'), 'utf8')
const frame = src.slice(src.indexOf('  private frame(now: number) {'), src.indexOf('  private crossingInView()'))
const check = src.slice(src.indexOf('  private checkFirstFrame() {'), src.indexOf('  private renderTrace()'))

describe('the scene: when its first complete frame is reported', () => {
  it('draws nothing until loaded, then holds its clock and propellers at 0 until the page has finished the handoff', () => {
    const ready = frame.indexOf('if (!this.ready) return')
    expect(ready).toBeGreaterThan(-1)
    // the loading picture is clock 0: so is every frame until startMotion (the picture gone), however long that took
    expect(frame.indexOf('if (this.moving && !this.start) this.start = now')).toBeGreaterThan(ready)
    expect(frame.indexOf('this.update(this.frozenAt ?? (this.start ? (now - this.start) / 1000 : 0), dt)')).toBeGreaterThan(frame.indexOf('this.start = now'))
    expect(src.match(/this\.moving = true/g)).toHaveLength(1)
    expect(src.slice(src.indexOf('  startMotion() {'), src.indexOf('  startMotion() {') + 60)).toContain('this.moving = true')
    expect(check).not.toContain('this.start')
    expect(src).toContain('const spinDt = this.start ? dt : 0') // the propellers too
    const load = src.slice(src.indexOf('  async load('), src.indexOf('  private patchSubMaterial'))
    expect(load.indexOf('this.sub.add(root)')).toBeLessThan(load.indexOf('await this.renderer.compileAsync('))
    expect(load.indexOf('await this.renderer.compileAsync(')).toBeLessThan(load.indexOf('this.ready = true'))
  })

  it('checks each drawn frame against the complete-frame rule until one passes, and reports it only once presented', () => {
    expect(frame.indexOf('if (!this.firstFrameDone) this.checkFirstFrame()')).toBeGreaterThan(frame.indexOf('this.renderer.render(this.scene, this.camera)'))
    expect(check).toMatch(/const complete = frameComplete\(\{[\s\S]*ready: this\.ready,[\s\S]*subParts:[\s\S]*subInView:[\s\S]*glError,[\s\S]*contextLost: gl\.isContextLost\(\),[\s\S]*lit,/)
    expect(check.indexOf('if (!complete) return')).toBeLessThan(check.indexOf('this.firstFrameDone = true'))
  })
})
