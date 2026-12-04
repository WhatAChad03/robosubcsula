import { act, fireEvent, render } from '@testing-library/react'
import fs from 'fs'
import path from 'path'
import { afterEach, describe, expect, it } from 'vitest'
import { MOTIONS, PARTS, SPECS } from './vehicle'
import VehiclePage from './VehiclePage'

afterEach(() => {
  document.title = ''
  document.head.querySelectorAll('meta[name="description"]').forEach((m) => m.remove())
})

async function page() {
  const r = render(<VehiclePage />)
  await act(async () => {})
  return r
}

describe('the Vehicle page', () => {
  it('is one document: the navbar with Vehicle marked, the heading (focusable for the router), the sections, the footer', async () => {
    const { container, unmount } = await page()
    expect(container.querySelectorAll('header.nav')).toHaveLength(1)
    expect(container.querySelector('[aria-current="page"]')?.getAttribute('href')).toBe('/vehicle')
    const h1s = container.querySelectorAll('h1')
    expect(h1s).toHaveLength(1)
    expect(h1s[0].textContent).toBe('Wailord')
    expect(h1s[0].tabIndex).toBe(-1)
    expect(h1s[0].hasAttribute('data-route-focus')).toBe(true)
    expect(container.querySelectorAll('main')).toHaveLength(1)
    expect(container.querySelector('footer.rw-footer')!.closest('main')).toBeNull()
    expect(document.title).toBe('Vehicle — RoboSubLA')
    // hero, then the sections in order, each named by its heading
    const names = [...container.querySelectorAll('main > section')].map((s) => document.getElementById(s.getAttribute('aria-labelledby')!)?.textContent)
    expect(names).toEqual(['Vehicle at a glance', 'Physical architecture', 'Propulsion', 'How it’s built'])
    expect(container.querySelectorAll('canvas, video, iframe')).toHaveLength(0)
    unmount()
  })

  it('says who built it and for what once, in the introduction, and keeps the specifications to the vehicle', async () => {
    const { container, unmount } = await page()
    const text = container.querySelector('main')!.textContent!
    expect(container.querySelector('.vp-hero__lead')!.textContent).toMatch(/students at Cal State LA/)
    expect(container.querySelector('.vp-hero__lead')!.textContent).toMatch(/RoboSub/)
    expect(text.match(/students at Cal State LA/g)).toHaveLength(1)
    expect(SPECS.map((s) => s.label)).not.toContain('Built by')
    expect(SPECS.map((s) => s.label)).not.toContain('Competition')
    // no section but the specifications counts the parts again
    for (const sel of ['.vp-hero__lead', '.vp-arch__head', '.vp-prop__lead']) expect(container.querySelector(sel)!.textContent, sel).not.toMatch(/\b(eight|8|four-bulkhead)\b/i)
    unmount()
  })

  it('qualifies the imagery once, in plain words, and claims no precision the evidence does not give', async () => {
    const { container, unmount } = await page()
    const text = container.querySelector('main')!.textContent!
    // one note that the pictures are a 3D visualization that differs from the built vehicle
    expect(text.match(/3D visualization/g)).toHaveLength(1)
    expect(container.querySelector('.vp-hero__note')!.textContent).toMatch(/differ from the built vehicle/)
    // no angle, dimension or mass the evidence cannot support; the propulsion schematic keeps its qualification
    expect(text).not.toMatch(/\d+\s?°|\b\d+(\.\d+)?\s?(mm|cm|m|kg|lb|in)\b/)
    expect(container.querySelector('.vp-prop__note')!.textContent).toMatch(/schematic/i)
    for (const img of container.querySelectorAll('img')) expect(img.getAttribute('alt')).not.toMatch(/\d+\s?°/)
    unmount()
  })

  it('lists the confirmed specifications', async () => {
    const { container, unmount } = await page()
    const rows = [...container.querySelectorAll('.vp-specs__row')]
    expect(rows.map((r) => r.querySelector('dt')!.textContent)).toEqual(SPECS.map((s) => s.label))
    expect(rows.map((r) => r.querySelector('.vp-specs__value')!.textContent)).toEqual(SPECS.map((s) => s.value))
    unmount()
  })

  it('selects one part at a time from its description or its marker, kept in step, and returns to the whole view', async () => {
    const { container, unmount } = await page()
    const key = () => [...container.querySelectorAll<HTMLButtonElement>('.vp-arch__key button[data-part]')]
    const detail = () => [...container.querySelectorAll('.vp-arch__detail [data-active]')].map((d) => d.getAttribute('data-for'))
    const all = container.querySelector<HTMLButtonElement>('.vp-arch__all')!
    const markers = () => [...container.querySelectorAll<HTMLButtonElement>('.vp-arch__marker')]
    const lit = () => [...container.querySelectorAll('.vp-arch__highlight[data-on]')].map((i) => i.getAttribute('data-part'))
    const pressed = () => key().filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.dataset.part)
    const marked = () => key().filter((b) => b.querySelector('.vp-arch__state[data-shown]')).map((b) => b.dataset.part)
    expect(key().map((b) => b.querySelector('.vp-arch__name')!.textContent)).toEqual(PARTS.map((p) => p.label))
    // the whole view to start with
    expect(all.getAttribute('aria-pressed')).toBe('true')
    expect(lit()).toEqual([])
    expect(container.querySelector('.vp-arch__figure')!.hasAttribute('data-focus')).toBe(false)
    // one description under the picture (the small screens' way to read it): the whole vehicle's to start with
    expect(detail()).toEqual(['all'])
    // a description selects its part: lit on the picture, its marker marked, the description itself marked in words
    act(() => { fireEvent.click(key()[1]) })
    expect(pressed()).toEqual(['cylinder'])
    expect(all.getAttribute('aria-pressed')).toBe('false')
    expect(lit()).toEqual(['cylinder'])
    expect(markers()[1].hasAttribute('data-on')).toBe(true)
    // "Selected" is always there (its space kept), shown only on the chosen row
    for (const b of key()) expect(b.querySelector('.vp-arch__state')!.textContent).toMatch(/Selected/)
    expect(marked()).toEqual(['cylinder'])
    expect(detail()).toEqual(['cylinder'])
    // a marker selects the same way, and the descriptions follow
    act(() => { fireEvent.click(markers()[4]) })
    expect(pressed()).toEqual(['thruster'])
    expect(lit()).toEqual(['thruster'])
    expect(detail()).toEqual(['thruster'])
    // with a part selected, passing the mouse over another changes nothing (no fight with the choice)
    const mouseOver = (el: Element) => { const e = new MouseEvent('pointerover', { bubbles: true }); Object.defineProperty(e, 'pointerType', { value: 'mouse' }); act(() => { el.dispatchEvent(e) }) }
    mouseOver(key()[0])
    expect(lit()).toEqual(['thruster'])
    // choosing it again, Escape, or "All parts" returns to the whole view
    act(() => { fireEvent.click(markers()[4]) })
    expect(lit()).toEqual([])
    expect(all.getAttribute('aria-pressed')).toBe('true')
    act(() => { fireEvent.click(key()[2]) })
    act(() => { fireEvent.keyDown(key()[2], { key: 'Escape' }) })
    expect(lit()).toEqual([])
    act(() => { fireEvent.click(key()[3]) })
    act(() => { fireEvent.click(all) })
    expect(lit()).toEqual([])
    expect(pressed()).toEqual([])
    expect(detail()).toEqual(['all'])
    // the controls come before the picture in the reading and tab order; one set of them (no second list of parts)
    const order = [...container.querySelectorAll('.vp-arch__key, .vp-arch__figure, .vp-arch__detail')].map((e) => e.className.split(' ')[0])
    expect(order).toEqual(['vp-arch__key', 'vp-arch__figure', 'vp-arch__detail'])
    expect(container.querySelectorAll('.vp-arch button[aria-pressed]')).toHaveLength(PARTS.length + 1)
    // every part's description is in the panel, all but the active one hidden (they reserve its height)
    expect([...container.querySelectorAll('.vp-arch__detail > [data-for]')].map((d) => d.getAttribute('data-for'))).toEqual(['all', ...PARTS.map((p) => p.id)])
    for (const d of container.querySelectorAll('.vp-arch__detail > [data-for]:not([data-active])')) expect(d.getAttribute('aria-hidden')).toBe('true')
    // with nothing selected, a mouse hover previews (a touch never does: it selects on tap instead)
    mouseOver(key()[0])
    expect(lit()).toEqual(['frame'])
    expect(pressed()).toEqual([])
    const touchOver = (el: Element) => { const e = new MouseEvent('pointerover', { bubbles: true }); Object.defineProperty(e, 'pointerType', { value: 'touch' }); act(() => { el.dispatchEvent(e) }) }
    act(() => { key()[0].dispatchEvent(Object.assign(new MouseEvent('pointerout', { bubbles: true }), {})) })
    touchOver(key()[2])
    expect(lit()).not.toContain('cap')
    // the markers are the pointer's way (out of the tab order, hidden from assistive technology); the list is everyone's
    for (const m of markers()) {
      expect(m.tabIndex).toBe(-1)
      expect(m.closest('[aria-hidden="true"]')).toBeTruthy()
    }
    unmount()
  })

  it('shows which thrusters each motion uses: one choice drives the buttons, diagram, example title and explanation', async () => {
    const { container, unmount } = await page()
    const buttons = [...container.querySelectorAll<HTMLButtonElement>('.vp-prop__motions button')]
    expect(buttons.map((b) => [b.querySelector('.vp-prop__motion')!.textContent, b.querySelector('.vp-prop__does')!.textContent])).toEqual(MOTIONS.map((m) => [m.label, m.does]))
    const active = () => [...container.querySelectorAll('.vp-thruster:not([data-sign="0"])')].map((g) => Number(g.getAttribute('data-id')))
    const status = container.querySelector('.vp-prop__status')!
    const explained = () => [...container.querySelectorAll('.vp-prop__explain > [data-active]')].map((e) => e.getAttribute('data-for'))
    expect(buttons[0].getAttribute('aria-pressed')).toBe('true') // surge first
    expect(active()).toEqual([5, 6, 7, 8])
    expect(status.getAttribute('aria-live')).toBe('polite')
    expect(status.textContent).toMatch(/Surge — forward/)
    expect(explained()).toEqual(['surge'])
    act(() => { fireEvent.click(buttons[3]) }) // heave
    expect(buttons.filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.textContent)).toEqual([expect.stringContaining('Heave')])
    expect(active()).toEqual([1, 2, 3, 4])
    expect(status.textContent).toMatch(/Heave — up/)
    expect(status.textContent).toMatch(/1, 2, 3 and 4/)
    expect(explained()).toEqual(['heave'])
    act(() => { fireEvent.click(buttons[2]) }) // yaw
    expect(status.textContent).toMatch(/Yaw — turning left/)
    expect(explained()).toEqual(['yaw'])
    // the chosen button says so in more than colour, in space every button keeps
    for (const b of buttons) expect(b.querySelector('.vp-prop__tick')).toBeTruthy()
    expect(buttons.filter((b) => b.querySelector('.vp-prop__tick[data-shown]')).map((b) => b.querySelector('.vp-prop__motion')!.textContent)).toEqual(['Yaw'])
    // one explanation per movement, all in one place (the panel as tall as the longest), only the chosen one shown
    const all = [...container.querySelectorAll('.vp-prop__explain > [data-for]')]
    expect(all.map((e) => e.getAttribute('data-for'))).toEqual(MOTIONS.map((m) => m.id))
    for (const e of all.filter((e) => !e.hasAttribute('data-active'))) expect(e.getAttribute('aria-hidden')).toBe('true')
    // reading order: controls, then the diagram, then the explanation, then the legend and the qualification
    const order = [...container.querySelectorAll('.vp-prop__motions, .vp-prop__figure, .vp-prop__explain, .vp-prop__aside')].map((e) => e.className.split(' ')[0])
    expect(order).toEqual(['vp-prop__motions', 'vp-prop__figure', 'vp-prop__explain', 'vp-prop__aside'])
    unmount()
  })

  it('ends with one invitation, to Engineering', async () => {
    const { container, unmount } = await page()
    const toEngineering = [...container.querySelectorAll('main a')].filter((a) => a.getAttribute('href') === '/engineering')
    expect(toEngineering).toHaveLength(1)
    expect(toEngineering[0].closest('section')!.className).toContain('vp-next')
    unmount()
  })

  it('loads the hero first and the rest lazily, every picture sized and described or marked decorative', async () => {
    const { container, unmount } = await page()
    const imgs = [...container.querySelectorAll('img')]
    for (const img of imgs) {
      expect(img.getAttribute('src')).toMatch(/^\/media\/vehicle\/[a-z-]+\.webp$/)
      expect(Number(img.getAttribute('width'))).toBeGreaterThan(0)
      expect(Number(img.getAttribute('height'))).toBeGreaterThan(0)
      expect(img.hasAttribute('alt')).toBe(true)
    }
    const hero = container.querySelector('.vp-hero img')!
    expect(hero.getAttribute('loading')).toBe('eager')
    expect(hero.getAttribute('alt')!.length).toBeGreaterThan(20)
    for (const img of imgs.filter((i) => i !== hero)) expect(img.getAttribute('loading')).toBe('lazy')
    // the generated background is decoration only (empty alt, no caption on the page)
    const water = imgs.find((i) => i.getAttribute('src')!.includes('illustrative'))!
    expect(water.getAttribute('alt')).toBe('')
    expect(container.querySelector('.vp-next')!.textContent).not.toMatch(/illustrative|background:/i)
    unmount()
  })

  it('moves only with the visitor’s consent: every animation and transition is off with reduced motion', () => {
    const css = fs.readFileSync(path.resolve(__dirname, 'vehicle.css'), 'utf8')
    const reduced = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'))
    expect(reduced).toMatch(/animation: none/)
    expect(reduced).toMatch(/transition: none/)
    expect(css).not.toMatch(/position:\s*fixed/)
  })
})
