import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { LineHeading } from './LineHeading'

describe('LineHeading', () => {
  it('exposes the full sentence to assistive tech and splits it into words', () => {
    const { container } = render(<LineHeading text="In the dark, it sees." />)
    expect(screen.getByRole('heading', { level: 2, name: 'In the dark, it sees.' })).toBeInTheDocument()
    expect(container.querySelectorAll('.reveal__word')).toHaveLength(5)
  })
})

describe('LineHeading with explicit lines', () => {
  it('keeps the mockup line breaks and can render the page h1', () => {
    const { container } = render(
      <LineHeading lines={['Designed.', 'Built. Tested.']} as="h1" id="t" className="title" />,
    )
    const h = screen.getByRole('heading', { level: 1, name: 'Designed. Built. Tested.' })
    expect(h).toHaveAttribute('id', 't')
    expect(h).toHaveClass('title')
    expect(container.querySelectorAll('.reveal__line')).toHaveLength(2)
    expect(container.querySelectorAll('.reveal__word')).toHaveLength(3)
  })
})
