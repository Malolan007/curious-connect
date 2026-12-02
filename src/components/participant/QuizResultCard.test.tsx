import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { defaultConfigs } from '@/lib/slideConfig'
import type { ParticipantState, QuizResult } from '@/types/participant'
import { ActivityScreen } from './ActivityScreen'
import { QuizResultCard } from './QuizResultCard'

const options = ['Red', 'Blue', 'Green']
const result = (over: Partial<QuizResult> = {}): QuizResult => ({
  answered: true, correct: true, points: 740, correct_option: 1, total_points: 1740, rank: 2, players: 12, ...over,
})

describe('QuizResultCard', () => {
  it('celebrates a correct answer with points, total and rank', () => {
    render(<QuizResultCard result={result()} options={options} />)
    expect(screen.getByRole('status')).toHaveTextContent('Correct!')
    expect(screen.getByText('+740 points')).toBeInTheDocument()
    expect(screen.getByText(/1740 points in total/)).toBeInTheDocument()
    expect(screen.getByText(/rank 2 of 12/)).toBeInTheDocument()
    expect(screen.queryByText(/The answer was/)).not.toBeInTheDocument()
  })

  it('a wrong answer shows the right option and no points', () => {
    render(<QuizResultCard result={result({ correct: false, points: 0, total_points: 1000, rank: 5 })} options={options} />)
    expect(screen.getByRole('status')).toHaveTextContent('Not quite')
    expect(screen.getByText('+0 points')).toBeInTheDocument()
    expect(screen.getByText('Blue')).toBeInTheDocument()
  })

  it('no answer: says so, without points', () => {
    render(<QuizResultCard result={result({ answered: false, correct: false, points: 0, total_points: 0, rank: null })} options={options} />)
    expect(screen.getByRole('status')).toHaveTextContent('No answer received')
    expect(screen.queryByText(/^\+/)).not.toBeInTheDocument()
    expect(screen.queryByText(/rank/)).not.toBeInTheDocument()
  })

  it('uses the singular for one point', () => {
    render(<QuizResultCard result={result({ points: 1, total_points: 1, rank: 1, players: 1 })} options={options} />)
    expect(screen.getByText('+1 point')).toBeInTheDocument()
    expect(screen.getByText(/1 point in total/)).toBeInTheDocument()
  })
})

describe('ActivityScreen and quiz results', () => {
  const state = (phase: 'open' | 'revealed', withResult: boolean): ParticipantState => ({
    server_now: new Date().toISOString(),
    event: { id: 'e', status: 'live', phase, phase_opened_at: new Date().toISOString(), title: 'T' },
    me: { id: 'p', name: 'Asha' },
    slide: { id: 's1', type: 'quiz', title: 'Q', config: { ...defaultConfigs.quiz(), options } },
    mine: { count: 1, payloads: [{ option: 1 }] },
    ...(withResult ? { result: result() } : {}),
  })
  const screenFor = (s: ParticipantState) => <ActivityScreen state={s} token={'t'.repeat(48)} clockOffsetMs={0} refresh={async () => {}} />

  it('shows the result card after reveal and not the generic notice', () => {
    render(screenFor(state('revealed', true)))
    expect(screen.getByRole('region', { name: 'Your result' })).toBeInTheDocument()
    expect(screen.queryByText(/presenter is showing the results/i)).not.toBeInTheDocument()
  })

  it('shows no result while the question is open', () => {
    render(screenFor(state('open', false)))
    expect(screen.queryByRole('region', { name: 'Your result' })).not.toBeInTheDocument()
  })
})
