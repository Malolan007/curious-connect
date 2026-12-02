import { toCsv, type CsvColumn } from '@/lib/csv'
import { supabase } from '@/lib/supabase'

export type ExportKind = 'responses' | 'quiz_scores' | 'questions'

interface ExportDef { rpc: string; label: string; file: string; columns: CsvColumn[] }

export const EXPORTS: Record<ExportKind, ExportDef> = {
  responses: {
    rpc: 'export_responses', label: 'All responses', file: 'responses',
    columns: [
      { key: 'slide_number', header: 'Slide' }, { key: 'slide_title', header: 'Slide title' }, { key: 'slide_type', header: 'Type' },
      { key: 'participant', header: 'Participant' }, { key: 'answer', header: 'Answer' }, { key: 'status', header: 'Status' },
      { key: 'upvotes', header: 'Upvotes' }, { key: 'submitted_at', header: 'Submitted at' },
    ],
  },
  quiz_scores: {
    rpc: 'export_quiz_scores', label: 'Quiz scores', file: 'quiz-scores',
    columns: [
      { key: 'slide_number', header: 'Slide' }, { key: 'question', header: 'Question' }, { key: 'participant', header: 'Participant' },
      { key: 'correct', header: 'Correct' }, { key: 'time_seconds', header: 'Time (seconds)' }, { key: 'points', header: 'Points' },
    ],
  },
  questions: {
    rpc: 'export_questions', label: 'Q&A questions', file: 'questions',
    columns: [
      { key: 'slide_number', header: 'Slide' }, { key: 'slide_title', header: 'Slide title' }, { key: 'question', header: 'Question' },
      { key: 'author', header: 'Author' }, { key: 'upvotes', header: 'Upvotes' }, { key: 'status', header: 'Status' },
      { key: 'submitted_at', header: 'Submitted at' },
    ],
  },
}

/** Fetches one export from the database (owner only) and returns it as CSV text. */
export async function exportCsv(kind: ExportKind, eventId: string): Promise<string> {
  const def = EXPORTS[kind]
  const { data, error } = await supabase.rpc(def.rpc, { p_event_id: eventId })
  if (error) throw new Error(error.message)
  return toCsv((data ?? []) as Array<Record<string, unknown>>, def.columns)
}

export const exportFilename = (kind: ExportKind, pin: string) => `rr-connect-${EXPORTS[kind].file}-${pin}.csv`
