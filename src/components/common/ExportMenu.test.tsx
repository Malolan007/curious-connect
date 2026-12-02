import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ exportCsv: vi.fn(), downloadCsv: vi.fn() }))
vi.mock('@/services/exportService', async () => {
  const actual = await vi.importActual<typeof import('@/services/exportService')>('@/services/exportService')
  return { ...actual, exportCsv: h.exportCsv }
})
vi.mock('@/lib/csv', async () => {
  const actual = await vi.importActual<typeof import('@/lib/csv')>('@/lib/csv')
  return { ...actual, downloadCsv: h.downloadCsv }
})
import { ExportMenu } from './ExportMenu'

const ui = () => <ExportMenu eventId="e1" pin="123456" buttonClass="btn" />

beforeEach(() => { h.exportCsv.mockReset().mockResolvedValue('A\r\n1\r\n'); h.downloadCsv.mockReset() })

describe('ExportMenu', () => {
  it('is closed until opened, then lists the three exports', async () => {
    render(ui())
    expect(screen.queryByRole('group', { name: 'Export data as CSV' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /export/i }))
    expect(screen.getByRole('button', { name: 'All responses' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Quiz scores' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Q&A questions' })).toBeInTheDocument()
  })

  it('downloads the chosen export for this event with a PIN-based file name, then closes', async () => {
    render(ui())
    await userEvent.click(screen.getByRole('button', { name: /export/i }))
    await userEvent.click(screen.getByRole('button', { name: 'Quiz scores' }))
    await waitFor(() => expect(h.downloadCsv).toHaveBeenCalledWith('rr-connect-quiz-scores-123456.csv', 'A\r\n1\r\n'))
    expect(h.exportCsv).toHaveBeenCalledWith('quiz_scores', 'e1')
    expect(screen.queryByRole('group', { name: 'Export data as CSV' })).not.toBeInTheDocument()
  })

  it('shows the error and downloads nothing when the database refuses', async () => {
    h.exportCsv.mockRejectedValueOnce(new Error('event not found'))
    render(ui())
    await userEvent.click(screen.getByRole('button', { name: /export/i }))
    await userEvent.click(screen.getByRole('button', { name: 'All responses' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('event not found')
    expect(h.downloadCsv).not.toHaveBeenCalled()
    expect(screen.getByRole('group', { name: 'Export data as CSV' })).toBeInTheDocument()
  })

  it('closes on Escape', async () => {
    render(ui())
    await userEvent.click(screen.getByRole('button', { name: /export/i }))
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('group', { name: 'Export data as CSV' })).not.toBeInTheDocument()
  })
})
