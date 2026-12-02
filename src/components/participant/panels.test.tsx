import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({ submitResponse: vi.fn(), voteQuestion: vi.fn() }))
vi.mock('@/services/participantService', async () => {
  const actual = await vi.importActual<typeof import('@/services/participantService')>('@/services/participantService')
  return { ...actual, submitResponse: api.submitResponse, voteQuestion: api.voteQuestion }
})
import { ParticipantApiError } from '@/services/participantService'
import { defaultConfigs } from '@/lib/slideConfig'
import type { PublicSlide } from '@/types/participant'
import { ChoicePanel } from './ChoicePanel'
import { QaPanel } from './QaPanel'
import { RankingPanel, ScalePanel } from './ScaleRankingPanels'
import type { PanelCtx } from './shared'
import { TextPanel } from './TextPanel'

const refresh = vi.fn(async () => {})
const ctx = (over: Partial<PanelCtx> = {}): PanelCtx => ({
  token: 't'.repeat(48), open: true, mine: { count: 0, payloads: [] }, name: 'Asha',
  phaseOpenedAt: new Date().toISOString(), clockOffsetMs: 0, refresh, ...over,
})
const slide = <T extends PublicSlide['type']>(type: T, config: Record<string, unknown> = {}) =>
  ({ id: 's1', type, title: 'Q', config: { ...defaultConfigs[type](), ...config } }) as unknown as Extract<PublicSlide, { type: T }>

beforeEach(() => { api.submitResponse.mockReset().mockResolvedValue({ ok: true, response_id: 'r' }); api.voteQuestion.mockReset(); refresh.mockClear() })

describe('single choice', () => {
  it('needs a selection, then submits the chosen option once', async () => {
    render(<ChoicePanel slide={slide('poll', { options: ['Red', 'Blue'] })} ctx={ctx()} />)
    const submit = screen.getByRole('button', { name: 'Submit' })
    expect(submit).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: /Blue/ }))
    await userEvent.click(submit)
    expect(api.submitResponse).toHaveBeenCalledWith('t'.repeat(48), 's1', { option: 1 })
    expect(refresh).toHaveBeenCalled()
  })
  it('shows the recorded vote and no submit button after refresh', () => {
    render(<ChoicePanel slide={slide('poll', { options: ['Red', 'Blue'] })} ctx={ctx({ mine: { count: 1, payloads: [{ option: 0 }] } })} />)
    expect(screen.getByRole('button', { name: /Red/ })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByRole('button', { name: 'Submit' })).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(/answer is in/i)
  })
  it('is locked when submissions are closed', async () => {
    render(<ChoicePanel slide={slide('poll')} ctx={ctx({ open: false })} />)
    for (const b of screen.getAllByRole('button', { name: /Option/ })) expect(b).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Submit' })).toBeDisabled()
  })
  it('turns "already submitted" into success rather than an error', async () => {
    api.submitResponse.mockRejectedValue(new ParticipantApiError('already_submitted'))
    render(<ChoicePanel slide={slide('poll')} ctx={ctx()} />)
    await userEvent.click(screen.getByRole('button', { name: /Option 1/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Submit' }))
    await waitFor(() => expect(refresh).toHaveBeenCalled())
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
  it('shows a friendly message for a failure and keeps the selection for a retry', async () => {
    api.submitResponse.mockRejectedValueOnce(new ParticipantApiError('network'))
    render(<ChoicePanel slide={slide('poll')} ctx={ctx()} />)
    await userEvent.click(screen.getByRole('button', { name: /Option 2/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Submit' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/No connection/)
    await userEvent.click(screen.getByRole('button', { name: 'Submit' }))
    expect(api.submitResponse).toHaveBeenCalledTimes(2)
    expect(api.submitResponse).toHaveBeenLastCalledWith(expect.any(String), 's1', { option: 1 })
  })
  it('does not send twice while a request is in flight', async () => {
    let finish!: () => void
    api.submitResponse.mockReturnValue(new Promise((r) => { finish = () => r({ ok: true }) }))
    render(<ChoicePanel slide={slide('poll')} ctx={ctx()} />)
    await userEvent.click(screen.getByRole('button', { name: /Option 1/ }))
    const submit = screen.getByRole('button', { name: 'Submit' })
    await userEvent.click(submit)
    await userEvent.click(submit)
    expect(api.submitResponse).toHaveBeenCalledTimes(1)
    finish()
  })
})

describe('multiple selection', () => {
  it('stops at max_choices and sends sorted indexes', async () => {
    render(<ChoicePanel slide={slide('multi_poll', { options: ['A', 'B', 'C'], max_choices: 2 })} ctx={ctx()} />)
    await userEvent.click(screen.getByRole('button', { name: /^C/ }))
    await userEvent.click(screen.getByRole('button', { name: /^A/ }))
    await userEvent.click(screen.getByRole('button', { name: /^B/ }))       // over the limit: ignored
    expect(screen.getByRole('button', { name: /^B/ })).toHaveAttribute('aria-pressed', 'false')
    await userEvent.click(screen.getByRole('button', { name: 'Submit' }))
    expect(api.submitResponse).toHaveBeenCalledWith(expect.any(String), 's1', { options: [0, 2] })
  })
})

describe('quiz', () => {
  it('locks in on tap, with no separate submit step', async () => {
    render(<ChoicePanel slide={slide('quiz', { options: ['w', 'x'], time_limit: 20 })} ctx={ctx()} />)
    await userEvent.click(screen.getByRole('button', { name: /^Bx|B\s*x/ }))
    expect(api.submitResponse).toHaveBeenCalledWith(expect.any(String), 's1', { option: 1 })
    expect(screen.queryByRole('button', { name: 'Submit' })).not.toBeInTheDocument()
  })
  it('disables answers once the server-based timer has run out', () => {
    const longAgo = new Date(Date.now() - 60_000).toISOString()
    render(<ChoicePanel slide={slide('quiz', { time_limit: 20 })} ctx={ctx({ phaseOpenedAt: longAgo })} />)
    for (const b of screen.getAllByRole('button')) expect(b).toBeDisabled()
  })
  it('uses the server clock offset, not the phone clock, for the countdown', () => {
    const opened = new Date(Date.now() - 10_000).toISOString()              // 10 s ago by the phone's clock
    render(<ChoicePanel slide={slide('quiz', { time_limit: 20 })} ctx={ctx({ phaseOpenedAt: opened, clockOffsetMs: 15_000 })} />)   // the server is 15 s ahead: 25 s elapsed
    for (const b of screen.getAllByRole('button')) expect(b).toBeDisabled()
  })
})

describe('word cloud and open-ended', () => {
  it('sends text, clears the box, and lists what was sent', async () => {
    render(<TextPanel slide={slide('word_cloud', { max_entries: 3, max_length: 20 })} ctx={ctx({ mine: { count: 1, payloads: [{ text: 'Robots' }] } })} />)
    await userEvent.type(screen.getByLabelText('Your answer'), 'AI')
    await userEvent.click(screen.getByRole('button', { name: 'Send' }))
    expect(api.submitResponse).toHaveBeenCalledWith(expect.any(String), 's1', { text: 'AI' })
    await waitFor(() => expect(screen.getByLabelText('Your answer')).toHaveValue(''))
    expect(screen.getByText('Robots')).toBeInTheDocument()
    expect(screen.getByText('2 of 3 left')).toBeInTheDocument()
  })
  it('keeps the text and shows the reason when the server refuses it', async () => {
    api.submitResponse.mockRejectedValue(new ParticipantApiError('not_allowed'))
    render(<TextPanel slide={slide('word_cloud')} ctx={ctx()} />)
    await userEvent.type(screen.getByLabelText('Your answer'), 'nope')
    await userEvent.click(screen.getByRole('button', { name: 'Send' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/not allowed/i)
    expect(screen.getByLabelText('Your answer')).toHaveValue('nope')
  })
  it('hides the input once the limit is reached', () => {
    render(<TextPanel slide={slide('word_cloud', { max_entries: 1 })} ctx={ctx({ mine: { count: 1, payloads: [{ text: 'one' }] } })} />)
    expect(screen.queryByLabelText('Your answer')).not.toBeInTheDocument()
    expect(screen.getByText('one')).toBeInTheDocument()
  })
  it('does not send blank text', async () => {
    render(<TextPanel slide={slide('open_ended')} ctx={ctx()} />)
    await userEvent.type(screen.getByLabelText('Your answer'), '   ')
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled()
  })
})

describe('scale', () => {
  it('sends the chosen value', async () => {
    render(<ScalePanel slide={slide('scale', { min: 1, max: 5 })} ctx={ctx()} />)
    expect(screen.getAllByRole('radio')).toHaveLength(5)
    await userEvent.click(screen.getByRole('radio', { name: '4' }))
    await userEvent.click(screen.getByRole('button', { name: 'Submit' }))
    expect(api.submitResponse).toHaveBeenCalledWith(expect.any(String), 's1', { value: 4 })
  })
})

describe('ranking', () => {
  it('reorders with the buttons and sends item indexes in order', async () => {
    render(<RankingPanel slide={slide('ranking', { items: ['a', 'b', 'c'] })} ctx={ctx()} />)
    await userEvent.click(screen.getByRole('button', { name: 'Move c up' }))
    await userEvent.click(screen.getByRole('button', { name: 'Move c up' }))
    await userEvent.click(screen.getByRole('button', { name: 'Send ranking' }))
    expect(api.submitResponse).toHaveBeenCalledWith(expect.any(String), 's1', { order: [2, 0, 1] })
  })
  it('cannot move the first item up or the last item down', () => {
    render(<RankingPanel slide={slide('ranking', { items: ['a', 'b'] })} ctx={ctx()} />)
    expect(screen.getByRole('button', { name: 'Move a up' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Move b down' })).toBeDisabled()
  })
})

describe('Q&A', () => {
  const q = (over = {}) => ({ id: 'q1', text: 'When is lunch?', author: null, upvotes: 2, mine: false, voted: false, ...over })
  it('asks a question, anonymous by default when the session allows it', async () => {
    render(<QaPanel slide={slide('qa', { allow_anonymous: true })} ctx={ctx({ name: null })} questions={[]} />)
    await userEvent.type(screen.getByLabelText('Your question'), 'Why?')
    await userEvent.click(screen.getByRole('button', { name: 'Send question' }))
    expect(api.submitResponse).toHaveBeenCalledWith(expect.any(String), 's1', { text: 'Why?', anonymous: true })
  })
  it('lets a named participant choose to ask anonymously', async () => {
    render(<QaPanel slide={slide('qa', { allow_anonymous: true })} ctx={ctx({ name: 'Asha' })} questions={[]} />)
    await userEvent.click(screen.getByLabelText('Ask anonymously'))
    await userEvent.type(screen.getByLabelText('Your question'), 'Hmm?')
    await userEvent.click(screen.getByRole('button', { name: 'Send question' }))
    expect(api.submitResponse).toHaveBeenCalledWith(expect.any(String), 's1', { text: 'Hmm?', anonymous: true })
  })
  it('explains when a name is required and none was given', () => {
    render(<QaPanel slide={slide('qa', { allow_anonymous: false })} ctx={ctx({ name: null })} questions={[q()]} />)
    expect(screen.queryByLabelText('Your question')).not.toBeInTheDocument()
    expect(screen.getByText(/needs your name/i)).toBeInTheDocument()
  })
  it('upvotes once; own and already-voted questions cannot be voted', async () => {
    api.voteQuestion.mockResolvedValue({ upvotes: 3 })
    render(<QaPanel slide={slide('qa')} ctx={ctx()} questions={[q(), q({ id: 'q2', text: 'Mine', mine: true }), q({ id: 'q3', text: 'Done', voted: true })]} />)
    await userEvent.click(screen.getByRole('button', { name: /Upvote: When is lunch/ }))
    expect(api.voteQuestion).toHaveBeenCalledWith(expect.any(String), 'q1')
    expect(screen.getByRole('button', { name: /Upvote: Mine/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: /Upvote: Done/ })).toBeDisabled()
  })
  it('shows the reason when a vote is refused', async () => {
    api.voteQuestion.mockRejectedValue(new ParticipantApiError('slide_closed'))
    render(<QaPanel slide={slide('qa')} ctx={ctx()} questions={[q()]} />)
    await userEvent.click(screen.getByRole('button', { name: /Upvote/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/closed/i)
  })
})
