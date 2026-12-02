import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({ submitResponse: vi.fn(), voteQuestion: vi.fn() }))
vi.mock('@/services/participantService', async () => {
  const actual = await vi.importActual<typeof import('@/services/participantService')>('@/services/participantService')
  return { ...actual, submitResponse: api.submitResponse, voteQuestion: api.voteQuestion }
})
import { newDraftSlide } from '@/lib/slideConfig'
import { PhonePreview } from './PhonePreview'

describe('PhonePreview', () => {
  it('renders the real participant screen for the slide, inert', () => {
    const slide = { ...newDraftSlide('poll', 'p', 's', 0), title: 'Favourite colour?' }
    render(<PhonePreview slide={slide} />)
    expect(screen.getByRole('img', { name: /phone preview of slide: favourite colour/i })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Favourite colour?' })).toBeInTheDocument()
    expect(screen.getByText('Option 1', { exact: false }).closest('[inert]')).not.toBeNull()
  })
  it('never submits anything, even if clicked', async () => {
    const slide = newDraftSlide('word_cloud', 'p', 's', 0)
    render(<PhonePreview slide={slide} />)
    // jsdom does not implement `inert`, so this checks the second guard: the submit path itself refuses.
    await userEvent.type(screen.getByLabelText('Your answer'), 'hello')
    await userEvent.click(screen.getByRole('button', { name: 'Send' }))
    expect(api.submitResponse).not.toHaveBeenCalled()
    expect(await screen.findByRole('alert')).toHaveTextContent(/only a preview/i)
  })
  it('Q&A upvotes are refused in the preview too', async () => {
    render(<PhonePreview slide={newDraftSlide('qa', 'p', 's', 0)} />)
    await userEvent.type(screen.getByLabelText('Your question'), 'Why?')
    await userEvent.click(screen.getByRole('button', { name: 'Send question' }))
    expect(api.submitResponse).not.toHaveBeenCalled(); expect(api.voteQuestion).not.toHaveBeenCalled()
  })
  it('does not start a quiz countdown (no phase has been opened)', () => {
    render(<PhonePreview slide={newDraftSlide('quiz', 'p', 's', 0)} />)
    expect(screen.queryByText(/seconds left/i)).not.toBeInTheDocument()
    for (const b of screen.getAllByRole('button')) expect(b).not.toBeDisabled()   // options are not time-locked
  })
})
