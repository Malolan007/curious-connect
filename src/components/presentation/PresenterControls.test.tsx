import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ComponentProps } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { PresenterControls } from './PresenterControls'

const noop = () => {}
const base = {
  event: { id: 'e', presentation_id: 'p', pin: '123456', status: 'live', active_slide_id: 's', phase: 'open', phase_opened_at: null },
  index: 1, total: 3, isInteractive: true, joined: 10, connected: 8, responses: 5, busy: false, error: null, qrShown: false,
  realtime: true, canModerate: false, moderating: false, isQuiz: false,
  onStart: noop, onPrev: noop, onNext: noop, onPause: noop, onResume: noop, onEnd: noop, onClose: noop, onReopen: noop, onReveal: noop,
  onToggleQr: noop, onToggleModerate: noop, onOpenSettings: noop,
} as const
const ui = (over: Record<string, unknown> = {}) => <PresenterControls {...({ ...base, ...over } as unknown as ComponentProps<typeof PresenterControls>)} />

describe('PresenterControls', () => {
  it('lobby: only Start, settings, join code and End', () => {
    render(ui({ event: { ...base.event, status: 'lobby' } }))
    expect(screen.getByRole('button', { name: /start event/i })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /next slide/i })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Event settings' })).toBeInTheDocument()
  })
  it('shows live counts, position and accepting state, and switches Close to Reopen', async () => {
    const onClose = vi.fn()
    const { rerender } = render(ui({ onClose }))
    expect(screen.getByText('8')).toBeInTheDocument(); expect(screen.getByText('/10')).toBeInTheDocument()
    expect(screen.getByText('2 / 3')).toBeInTheDocument()
    expect(screen.getByText(/5 responses · accepting/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /close/i }))
    expect(onClose).toHaveBeenCalled()
    rerender(ui({ event: { ...base.event, phase: 'closed' } }))
    expect(screen.getByRole('button', { name: /reopen/i })).toBeInTheDocument()
  })
  it('Moderate appears only where it applies, and reflects its state', () => {
    const { rerender } = render(ui())
    expect(screen.queryByRole('button', { name: /moderate/i })).not.toBeInTheDocument()
    rerender(ui({ canModerate: true, moderating: true }))
    expect(screen.getByRole('button', { name: /moderate/i })).toHaveAttribute('aria-pressed', 'true')
  })
  it('tells the presenter whether Realtime is connected', () => {
    const { rerender } = render(ui())
    expect(screen.getByRole('img', { name: 'Realtime connected' })).toBeInTheDocument()
    rerender(ui({ realtime: false }))
    expect(screen.getByRole('img', { name: 'Realtime not connected' })).toBeInTheDocument()
  })
  it('first slide cannot go back, last cannot go forward; paused offers Resume', () => {
    const { rerender } = render(ui({ index: 0 }))
    expect(screen.getByRole('button', { name: 'Previous slide' })).toBeDisabled()
    rerender(ui({ index: 2 }))
    expect(screen.getByRole('button', { name: 'Next slide' })).toBeDisabled()
    rerender(ui({ event: { ...base.event, status: 'paused' } }))
    expect(screen.getByRole('button', { name: /resume/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Next slide' })).toBeDisabled()
  })
})
