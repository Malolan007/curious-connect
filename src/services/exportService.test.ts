import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ rpc: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: h.rpc } }))
import { exportCsv, exportFilename } from './exportService'

beforeEach(() => h.rpc.mockReset())

describe('exportCsv', () => {
  it('calls the owner-only function for the event and builds CSV with the documented columns', async () => {
    h.rpc.mockResolvedValue({ data: [{ slide_number: 1, question: 'Q?', participant: 'Asha', correct: true, time_seconds: 3.2, points: 900 }], error: null })
    const csv = await exportCsv('quiz_scores', 'e1')
    expect(h.rpc).toHaveBeenCalledWith('export_quiz_scores', { p_event_id: 'e1' })
    expect(csv).toBe('Slide,Question,Participant,Correct,Time (seconds),Points\r\n1,Q?,Asha,true,3.2,900\r\n')
  })

  it('neutralises formulas typed by participants', async () => {
    h.rpc.mockResolvedValue({ data: [{ slide_number: 2, slide_title: 'Open', slide_type: 'open_ended', participant: 'Ben', answer: '=1+1', status: 'visible', upvotes: 0, submitted_at: 't' }], error: null })
    const csv = await exportCsv('responses', 'e1')
    expect(csv.split('\r\n')[1]).toBe("2,Open,open_ended,Ben,'=1+1,visible,0,t")
  })

  it('returns only a header for an event with no data', async () => {
    h.rpc.mockResolvedValue({ data: null, error: null })
    expect(await exportCsv('questions', 'e1')).toBe('Slide,Slide title,Question,Author,Upvotes,Status,Submitted at\r\n')
  })

  it('throws the database message on error', async () => {
    h.rpc.mockResolvedValue({ data: null, error: { message: 'event not found' } })
    await expect(exportCsv('responses', 'e1')).rejects.toThrow('event not found')
  })

  it('names files by export and PIN', () => {
    expect(exportFilename('responses', '123456')).toBe('rr-connect-responses-123456.csv')
    expect(exportFilename('questions', '123456')).toBe('rr-connect-questions-123456.csv')
  })
})
