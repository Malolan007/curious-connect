import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { newDraftSlide, validateSlide, type Slide } from '@/lib/slideConfig'
import { SlideEditor } from './SlideEditor'
import { SlideSettings } from './SlideSettings'

const quiz = (patch: Partial<Slide> = {}) => ({ ...newDraftSlide('quiz', 'p', 's', 0), ...patch }) as Slide

describe('SlideEditor', () => {
  it('quiz: one radio per option, marks the correct one and reports a pick', async () => {
    const onChange = vi.fn()
    const slide = quiz({ answer: 1 })
    render(<SlideEditor slide={slide} errors={{}} onChange={onChange} onChangeType={() => {}} />)
    const radios = screen.getAllByRole('radio')
    expect(radios).toHaveLength(4)
    expect(radios[1]).toBeChecked()
    await userEvent.click(radios[3])
    const updater = onChange.mock.calls.at(-1)![0] as (s: Slide) => Slide
    expect(updater(slide).answer).toBe(3)
  })

  it('shows field errors next to the field', () => {
    const slide = quiz({ title: '', answer: null })
    render(<SlideEditor slide={slide} errors={validateSlide(slide)} onChange={() => {}} onChangeType={() => {}} />)
    expect(screen.getByText('Add a title or question')).toBeInTheDocument()
    expect(screen.getByText('Choose the correct answer')).toBeInTheDocument()
  })

  it('cannot remove options below the minimum', () => {
    const slide = { ...newDraftSlide('poll', 'p', 's', 0) } as Slide   // 2 options
    render(<SlideEditor slide={slide} errors={{}} onChange={() => {}} onChangeType={() => {}} />)
    for (const b of screen.getAllByRole('button', { name: /remove answer options/i })) expect(b).toBeDisabled()
  })

  it('offers every slide type in the type selector', () => {
    render(<SlideEditor slide={quiz()} errors={{}} onChange={() => {}} onChangeType={() => {}} />)
    expect(screen.getByRole('combobox', { name: /slide type/i }).querySelectorAll('option')).toHaveLength(11)
  })
})

describe('SlideSettings', () => {
  it('warns when a quiz has no correct answer yet', () => {
    render(<SlideSettings slide={quiz({ answer: null })} errors={{}} onChange={() => {}} />)
    expect(screen.getByRole('status')).toHaveTextContent(/correct answer/i)
  })
  it('changes the background', async () => {
    const onChange = vi.fn()
    const slide = quiz()
    render(<SlideSettings slide={slide} errors={{}} onChange={onChange} />)
    await userEvent.click(screen.getByLabelText('Light'))
    const next = (onChange.mock.calls.at(-1)![0] as (s: Slide) => Slide)(slide)
    expect(next.config.design?.background).toBe('light')
  })
})
