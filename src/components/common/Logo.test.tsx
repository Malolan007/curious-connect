import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { EchoMark, Logo } from './Logo'

describe('Logo', () => {
  it('says ECHO and nothing else; the mark is decorative', () => {
    const { container } = render(<Logo />)
    expect(screen.getByText('ECHO')).toBeInTheDocument()
    expect(container.textContent).toBe('ECHO')
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
  })

  it('has light text on dark surfaces and dark text on light ones', () => {
    const light = render(<Logo tone="light" />)
    expect(light.container.firstElementChild!.className).toContain('text-white')
    const dark = render(<Logo />)
    expect(dark.container.firstElementChild!.className).toContain('text-ink')
  })

  it('gives each mark its own gradient id, so two on one page never clash', () => {
    const { container } = render(<><EchoMark /><EchoMark /></>)
    const ids = [...container.querySelectorAll('linearGradient')].map((g) => g.id)
    expect(ids).toHaveLength(2)
    expect(new Set(ids).size).toBe(2)
    ids.forEach((id) => expect(id).toMatch(/^echo-[a-zA-Z0-9]+$/))      // safe to use inside url(#...)
  })
})
