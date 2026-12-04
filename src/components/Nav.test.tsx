import { act, fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { Nav } from './Nav'

describe('Nav (mobile menu)', () => {
  it('has a menu button that toggles the link list and closes after choosing a link', () => {
    const { container } = render(<Nav />)
    const button = screen.getByRole('button', { name: /menu/i })
    const list = container.querySelector('.nav__links')!
    expect(button).toHaveAttribute('aria-controls', list.id)
    expect(button).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(button)
    expect(button).toHaveAttribute('aria-expanded', 'true')
    expect(container.querySelector('.nav')).toHaveClass('nav--open')
    fireEvent.click(screen.getByRole('link', { name: 'Team' }))
    expect(button).toHaveAttribute('aria-expanded', 'false')
    expect(container.querySelector('.nav')).not.toHaveClass('nav--open')
  })
})

describe('Nav (the site\'s pages)', () => {
  it('links the wordmark home and the four pages by their addresses, in order', () => {
    const { container } = render(<Nav />)
    expect(container.querySelector('.nav__brand')?.getAttribute('href')).toBe('/')
    expect([...container.querySelectorAll('.nav__links a')].map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['Vehicle', '/vehicle'], ['Engineering', '/engineering'], ['Competition', '/competition'], ['Team', '/team'],
    ])
    // the homepage: nothing marked
    expect(container.querySelectorAll('[aria-current]')).toHaveLength(0)
  })

  it('marks the current page, and only it', () => {
    for (const id of ['vehicle', 'engineering', 'competition', 'team'] as const) {
      const { container, unmount } = render(<Nav current={id} />)
      expect([...container.querySelectorAll('[aria-current]')].map((a) => [a.getAttribute('href'), a.getAttribute('aria-current')])).toEqual([[`/${id}`, 'page']])
      unmount()
    }
  })

  it('takes the homepage dive\'s ref and class (its colours set with each frame), and no hero watch there', () => {
    const observe = vi.fn()
    vi.stubGlobal('IntersectionObserver', class { observe = observe; disconnect() {} })
    const hero = document.createElement('section')
    hero.id = 'top'
    document.body.appendChild(hero)
    const ref = { current: null as HTMLElement | null }
    const { container } = render(<Nav headerRef={ref} className="rw-nav" heroTone={false} />)
    expect(ref.current).toBe(container.querySelector('header'))
    expect(ref.current?.className).toBe('nav rw-nav')
    expect(observe).not.toHaveBeenCalled()
    hero.remove()
    vi.unstubAllGlobals()
  })
})

describe('Nav (contrast over the bright hero)', () => {
  it('uses dark text while the sunlit hero is behind it and light text over the water', () => {
    let notify: (entries: Array<{ isIntersecting: boolean }>) => void = () => {}
    const observed: Element[] = []
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(cb: typeof notify) {
          notify = cb
        }
        observe(el: Element) {
          observed.push(el)
        }
        disconnect() {}
      },
    )
    const hero = document.createElement('section')
    hero.id = 'top'
    document.body.appendChild(hero)
    const { container } = render(<Nav />)
    expect(observed).toContain(hero)
    act(() => notify([{ isIntersecting: true }]))
    expect(container.querySelector('.nav')).toHaveClass('nav--on-light')
    act(() => notify([{ isIntersecting: false }]))
    expect(container.querySelector('.nav')).not.toHaveClass('nav--on-light')
    hero.remove()
    vi.unstubAllGlobals()
  })
})
