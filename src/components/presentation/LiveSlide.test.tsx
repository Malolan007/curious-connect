import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { newDraftSlide, type Slide } from '@/lib/slideConfig'
import type { SlideResults } from '@/types/results'
import { LiveSlide } from './LiveSlide'

const slide = (type: Slide['type'], patch: Record<string, unknown> = {}, title = 'Question?') =>
  ({ ...newDraftSlide(type, 'p', 's1', 0), title, config: { ...newDraftSlide(type, 'p', 's1', 0).config, ...patch } }) as Slide
const base = { server_now: new Date().toISOString(), status: 'live', phase: 'open', phase_opened_at: new Date().toISOString(), joined: 3, connected: 3, slide_id: 's1', responses: 3, respondents: 3 } as const
const res = (r: object) => ({ ...base, ...r }) as unknown as SlideResults
const props = { clockOffsetMs: 0, moderating: false, onRemove: () => {} }

describe('LiveSlide', () => {
  it('shows a poll with its options, percentages and the phase', () => {
    render(<LiveSlide slide={slide('poll', { options: ['Red', 'Blue'] })} results={res({ type: 'poll', data: { counts: [2, 1] } })} {...props} />)
    expect(screen.getByRole('heading', { name: 'Question?' })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Red: 2 responses, 67 percent' })).toBeInTheDocument()
    expect(screen.getByText(/3 responses · Accepting responses/)).toBeInTheDocument()
  })
  it('multiple selection bars are a share of people, not of ticks', () => {
    render(<LiveSlide slide={slide('multi_poll', { options: ['A', 'B'] })} results={res({ type: 'multi_poll', respondents: 4, responses: 4, data: { counts: [4, 2] } })} {...props} />)
    expect(screen.getByRole('img', { name: 'A: 4 responses, 100 percent' })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'B: 2 responses, 50 percent' })).toBeInTheDocument()
  })
  it('ignores results that belong to a different slide (stale refresh after navigation)', () => {
    render(<LiveSlide slide={slide('poll', { options: ['Red', 'Blue'] })} results={res({ slide_id: 'other', type: 'poll', data: { counts: [9, 9] } })} {...props} />)
    expect(screen.getByText('Loading results…')).toBeInTheDocument()
    expect(screen.queryByRole('img', { name: /Red/ })).not.toBeInTheDocument()
  })
  it('ignores results of a different type for the same slide id', () => {
    render(<LiveSlide slide={slide('poll')} results={res({ type: 'scale', data: { min: 1, max: 5, counts: [0, 0, 0, 0, 0], average: null } })} {...props} />)
    expect(screen.getByText('Loading results…')).toBeInTheDocument()
  })
  it('quiz: hides the distribution until the answer is revealed, then highlights it', () => {
    const q = slide('quiz', { options: ['w', 'x'], time_limit: 20 })
    const { rerender } = render(<LiveSlide slide={q} results={res({ type: 'quiz', data: { counts: [1, 2], correct: null } })} {...props} />)
    expect(screen.getByText('answers so far')).toBeInTheDocument()
    expect(screen.queryByRole('img', { name: /w:/ })).not.toBeInTheDocument()
    expect(screen.getByRole('timer')).toBeInTheDocument()
    rerender(<LiveSlide slide={q} results={res({ phase: 'revealed', type: 'quiz', data: { counts: [1, 2], correct: 1 } })} {...props} />)
    expect(screen.getByLabelText('Correct answer')).toBeInTheDocument()
    expect(screen.queryByRole('timer')).not.toBeInTheDocument()
  })
  it('quiz timer counts down on the server clock', () => {
    const q = slide('quiz', { time_limit: 20 })
    const opened = new Date(Date.now() - 5000).toISOString()
    render(<LiveSlide slide={q} results={res({ phase_opened_at: opened, type: 'quiz', data: { counts: [0, 0, 0, 0], correct: null } })} {...props} clockOffsetMs={10000} />)
    expect(screen.getByRole('timer')).toHaveAttribute('aria-label', '5 seconds left')   // 20 - (5 s + 10 s offset)
  })
  it('content slides render as designed with no results panel', () => {
    render(<LiveSlide slide={slide('heading', {}, 'Welcome')} results={null} {...props} />)
    expect(screen.getByText('Welcome')).toBeInTheDocument()
    expect(screen.queryByText('Loading results…')).not.toBeInTheDocument()
  })
  it('passes the moderation switch to feeds', () => {
    render(<LiveSlide slide={slide('open_ended')} results={res({ type: 'open_ended', data: { items: [{ id: 'a', text: 'Hi', name: null, at: '' }] } })} {...props} moderating />)
    expect(screen.getByRole('button', { name: 'Remove answer: Hi' })).toBeInTheDocument()
  })
})

describe('LiveSlide leaderboard', () => {
  const q = slide('quiz', { options: ['w', 'x'], time_limit: 20 })
  const revealed = res({ phase: 'revealed', type: 'quiz', data: { counts: [1, 2], correct: 1 } })
  const board = { server_now: '', players: 3, entries: [
    { rank: 1, name: 'Asha', points: 1745, correct: 2 },
    { rank: 2, name: 'Ben', points: 1000, correct: 1 },
    { rank: 2, name: 'Dee', points: 1000, correct: 1 },
  ] }

  it('shows the leaderboard beside the answer once revealed, with shared ranks', () => {
    render(<LiveSlide slide={q} results={revealed} leaderboard={board} {...props} />)
    const list = screen.getByRole('region', { name: 'Leaderboard' })
    expect(list).toHaveTextContent('Asha')
    expect(list).toHaveTextContent('1745')
    expect(screen.getAllByRole('listitem').filter((li) => li.textContent?.startsWith('2'))).toHaveLength(2)
    expect(screen.getByRole('img', { name: /x: 2 responses/ })).toBeInTheDocument()
  })

  it('never shows a leaderboard before the answer is revealed, even if one is supplied', () => {
    render(<LiveSlide slide={q} results={res({ type: 'quiz', data: { counts: [1, 2], correct: null } })} leaderboard={board} {...props} />)
    expect(screen.queryByRole('region', { name: 'Leaderboard' })).not.toBeInTheDocument()
    expect(screen.getByText('answers so far')).toBeInTheDocument()
  })

  it('says so when nobody has scored yet', () => {
    render(<LiveSlide slide={q} results={revealed} leaderboard={{ server_now: '', players: 0, entries: [] }} {...props} />)
    expect(screen.getByText('No scores yet.')).toBeInTheDocument()
  })
})
