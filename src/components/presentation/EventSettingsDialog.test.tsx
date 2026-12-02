import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({ getEventSettings: vi.fn(), updateEventSettings: vi.fn() }))
vi.mock('@/services/eventService', () => api)
import { EventSettingsDialog } from './EventSettingsDialog'

beforeEach(() => {
  api.getEventSettings.mockReset().mockResolvedValue({ allow_names: true, profanity_filter: true, max_participants: 200 })
  api.updateEventSettings.mockReset().mockResolvedValue(undefined)
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
})

describe('EventSettingsDialog', () => {
  it('loads the current settings and saves only after a change is made', async () => {
    const onClose = vi.fn()
    render(<EventSettingsDialog open eventId="e1" onClose={onClose} />)
    const names = await screen.findByRole('switch', { name: /ask participants for a name/i })
    expect(names).toHaveAttribute('aria-checked', 'true')
    await userEvent.click(names)
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(api.updateEventSettings).toHaveBeenCalledWith('e1', { allow_names: false, profanity_filter: true, max_participants: 200 })
  })
  it('blocks an invalid capacity', async () => {
    render(<EventSettingsDialog open eventId="e1" onClose={() => {}} />)
    const field = await screen.findByLabelText('Maximum participants')
    await userEvent.clear(field); await userEvent.type(field, '0')
    expect(screen.getByText(/whole number from 1 to 1000/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
  })
  it('shows a load error and a save error without closing', async () => {
    api.getEventSettings.mockRejectedValueOnce(new Error('no access'))
    const { unmount } = render(<EventSettingsDialog open eventId="e1" onClose={() => {}} />)
    expect(await screen.findByRole('alert')).toHaveTextContent('no access')
    unmount()
    const onClose = vi.fn()
    api.updateEventSettings.mockRejectedValueOnce(new Error('could not save'))
    render(<EventSettingsDialog open eventId="e1" onClose={onClose} />)
    await userEvent.click(await screen.findByRole('switch', { name: /block profanity/i }))
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('could not save')
    expect(onClose).not.toHaveBeenCalled()
  })
})
