import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({ checkPin: vi.fn(), joinEvent: vi.fn() }))
vi.mock('@/services/participantService', async () => {
  const actual = await vi.importActual<typeof import('@/services/participantService')>('@/services/participantService')
  return { ...actual, checkPin: api.checkPin, joinEvent: api.joinEvent }
})
import { clearSession, currentSession, saveSession } from '@/lib/participantSession'
import JoinPage from './JoinPage'

const joined = { ok: true, token: 'x'.repeat(48), event_id: 'e1', participant_id: 'p1', name: 'Asha', title: 'Town hall' }
const renderAt = (url: string) => render(
  <MemoryRouter initialEntries={[url]}>
    <Routes><Route path="/" element={<JoinPage />} /><Route path="/join" element={<JoinPage />} /><Route path="/play" element={<p>PLAY SCREEN</p>} /></Routes>
  </MemoryRouter>,
)

beforeEach(() => { api.checkPin.mockReset(); api.joinEvent.mockReset(); clearSession(); localStorage.clear() })

describe('JoinPage', () => {
  it('only continues with a 6-digit PIN and strips non-digits', async () => {
    renderAt('/join')
    const input = screen.getByLabelText('Event PIN')
    await userEvent.type(input, '12ab34')
    expect(input).toHaveValue('1234')
    expect(screen.getByRole('button', { name: /Continue/ })).toBeDisabled()
    expect(api.checkPin).not.toHaveBeenCalled()
  })

  it('walks PIN -> name -> joined, and stores the session', async () => {
    api.checkPin.mockResolvedValue({ ok: true, allow_names: true })
    api.joinEvent.mockResolvedValue(joined)
    renderAt('/join')
    await userEvent.type(screen.getByLabelText('Event PIN'), '123456')
    await userEvent.click(screen.getByRole('button', { name: /Continue/ }))
    await userEvent.type(await screen.findByLabelText(/Your name/), '  Asha ')
    await userEvent.click(screen.getByRole('button', { name: /^Join/ }))
    expect(await screen.findByText('PLAY SCREEN')).toBeInTheDocument()
    expect(api.joinEvent).toHaveBeenCalledWith('123456', 'Asha')
    expect(currentSession()).toMatchObject({ eventId: 'e1', token: joined.token, pin: '123456', name: 'Asha' })
  })

  it('shows a clear message for an unknown PIN and stays on the PIN step', async () => {
    api.checkPin.mockResolvedValue({ ok: false, reason: 'not_found' })
    renderAt('/join')
    await userEvent.type(screen.getByLabelText('Event PIN'), '999999')
    await userEvent.click(screen.getByRole('button', { name: /Continue/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not find a live session/i)
    expect(screen.getByLabelText('Event PIN')).toBeInTheDocument()
  })

  it('explains rate limiting, and a network failure', async () => {
    api.checkPin.mockResolvedValueOnce({ ok: false, reason: 'too_many_attempts' })
    renderAt('/join')
    await userEvent.type(screen.getByLabelText('Event PIN'), '111111')
    await userEvent.click(screen.getByRole('button', { name: /Continue/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/too many wrong attempts/i)
    const { ParticipantApiError } = await import('@/services/participantService')
    api.checkPin.mockRejectedValueOnce(new ParticipantApiError('network'))
    await userEvent.click(screen.getByRole('button', { name: /Continue/ }))
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/No connection/))
  })

  it('QR link: fills the PIN from the URL and checks it straight away', async () => {
    api.checkPin.mockResolvedValue({ ok: true, allow_names: true })
    renderAt('/join?pin=654321')
    expect(await screen.findByLabelText(/Your name/)).toBeInTheDocument()
    expect(api.checkPin).toHaveBeenCalledWith('654321')
    expect(screen.getByText(/654 321/)).toBeInTheDocument()
  })

  it('skips the name step when the event does not collect names', async () => {
    api.checkPin.mockResolvedValue({ ok: true, allow_names: false })
    api.joinEvent.mockResolvedValue({ ...joined, name: null })
    renderAt('/join?pin=654321')
    expect(await screen.findByText('PLAY SCREEN')).toBeInTheDocument()
    expect(api.joinEvent).toHaveBeenCalledWith('654321', '')
  })

  it('goes straight back into an existing session (refresh, or reopening the tab)', async () => {
    saveSession({ eventId: 'e1', participantId: 'p1', token: 'x'.repeat(48), name: null, pin: '123456', title: 'T' })
    renderAt('/')
    expect(await screen.findByText('PLAY SCREEN')).toBeInTheDocument()
    expect(api.checkPin).not.toHaveBeenCalled()
  })

  it('scanning a different event\'s QR code replaces the old session', async () => {
    saveSession({ eventId: 'e1', participantId: 'p1', token: 'x'.repeat(48), name: null, pin: '123456', title: 'T' })
    api.checkPin.mockResolvedValue({ ok: true, allow_names: true })
    renderAt('/join?pin=222222')
    expect(await screen.findByLabelText(/Your name/)).toBeInTheDocument()
    expect(currentSession()).toBeNull()
  })
})
