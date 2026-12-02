import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { THEMES } from '../slideTheme'
import { BarResults } from './BarResults'
import { OpenEndedResults, QaResults } from './FeedResults'
import { RankingResults, ScaleResults } from './ScaleRankingResults'
import { WordCloudView, wordSizes } from './WordCloudView'

const theme = THEMES.navy

describe('BarResults', () => {
  it('shows counts, rounded percentages and accessible labels', () => {
    render(<BarResults options={['Red', 'Blue', 'Green']} counts={[2, 1, 0]} total={3} theme={theme} />)
    expect(screen.getByRole('img', { name: 'Red: 2 responses, 67 percent' })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Blue: 1 responses, 33 percent' })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Green: 0 responses, 0 percent' })).toBeInTheDocument()
  })
  it('handles no responses without dividing by zero', () => {
    render(<BarResults options={['A', 'B']} counts={[0, 0]} total={0} theme={theme} />)
    expect(screen.getAllByText(/^0%/)).toHaveLength(2)
  })
  it('marks the correct option and dims the others when revealed', () => {
    render(<BarResults options={['A', 'B']} counts={[1, 3]} total={4} theme={theme} correct={1} />)
    expect(screen.getByLabelText('Correct answer')).toBeInTheDocument()
    const items = screen.getAllByRole('listitem')
    expect(items[0].className).toMatch(/opacity-50/)
    expect(items[1].className).not.toMatch(/opacity-50/)
  })
})

describe('word cloud', () => {
  it('sizes grow with frequency, within bounds, and the largest word gets the maximum', () => {
    const sized = wordSizes([{ text: 'a', count: 100 }, { text: 'b', count: 25 }, { text: 'c', count: 1 }], 20, 100)
    expect(sized[0].size).toBe(100)
    expect(sized[1].size).toBeGreaterThan(sized[2].size)
    expect(sized[2].size).toBeGreaterThanOrEqual(20)
    expect(wordSizes([{ text: 'only', count: 1 }])[0].size).toBe(120)
  })
  it('shows an empty state before any word arrives', () => {
    render(<WordCloudView words={[]} theme={theme} />)
    expect(screen.getByText(/waiting for the first word/i)).toBeInTheDocument()
  })
  it('falls back to a readable wrapped layout when text cannot be measured (no canvas)', () => {
    // jsdom has no canvas, so layout throws: this exercises the real fallback path.
    render(<WordCloudView words={[{ text: 'Robots', count: 5 }, { text: 'AI', count: 1 }]} theme={theme} />)
    const list = screen.getByRole('list', { name: /word cloud of 2 words/i })
    const words = within(list).getAllByRole('listitem')
    expect(words.map((w) => w.textContent)).toEqual(['Robots', 'AI'])
    expect(parseFloat(words[0].style.fontSize)).toBeGreaterThan(parseFloat(words[1].style.fontSize))
  })
})

describe('feeds and moderation', () => {
  const items = [{ id: 'a', text: 'Great talk', name: 'Asha', at: '2026-01-01' }, { id: 'b', text: 'Too fast', name: null, at: '2026-01-01' }]
  it('open-ended: shows answers and names, and hides remove buttons until moderating', () => {
    const { rerender } = render(<OpenEndedResults items={items} theme={theme} moderating={false} onRemove={() => {}} />)
    expect(screen.getByText('Great talk')).toBeInTheDocument(); expect(screen.getByText('Asha')).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    rerender(<OpenEndedResults items={items} theme={theme} moderating onRemove={() => {}} />)
    expect(screen.getAllByRole('button')).toHaveLength(2)
  })
  it('open-ended: remove reports the right answer', async () => {
    const onRemove = vi.fn()
    render(<OpenEndedResults items={items} theme={theme} moderating onRemove={onRemove} />)
    await userEvent.click(screen.getByRole('button', { name: 'Remove answer: Too fast' }))
    expect(onRemove).toHaveBeenCalledWith('b')
  })
  it('q&a: upvotes, "Anonymous" for hidden authors, and moderation', async () => {
    const onRemove = vi.fn()
    render(<QaResults items={[{ id: 'q1', text: 'When is lunch?', author: null, upvotes: 4, at: '' }, { id: 'q2', text: 'Slides?', author: 'Chen', upvotes: 1, at: '' }]} theme={theme} moderating onRemove={onRemove} />)
    expect(screen.getByText('Anonymous')).toBeInTheDocument(); expect(screen.getByText('Chen')).toBeInTheDocument()
    expect(screen.getByText('4')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Remove question: When is lunch?' }))
    expect(onRemove).toHaveBeenCalledWith('q1')
  })
  it('empty states', () => {
    render(<><OpenEndedResults items={[]} theme={theme} moderating={false} onRemove={() => {}} /><QaResults items={[]} theme={theme} moderating={false} onRemove={() => {}} /></>)
    expect(screen.getByText(/first answer/i)).toBeInTheDocument(); expect(screen.getByText(/first question/i)).toBeInTheDocument()
  })
})

describe('scale and ranking', () => {
  it('scale: distribution, labels and average (one decimal); dash when nobody answered', () => {
    const { rerender } = render(<ScaleResults min={1} max={5} counts={[0, 0, 1, 1, 1]} average={4} minLabel="Low" maxLabel="High" theme={theme} />)
    expect(screen.getByText('4.0')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: /1: 0, 2: 0, 3: 1, 4: 1, 5: 1/ })).toBeInTheDocument()
    expect(screen.getByText('Low')).toBeInTheDocument(); expect(screen.getByText('High')).toBeInTheDocument()
    rerender(<ScaleResults min={1} max={5} counts={[0, 0, 0, 0, 0]} average={null} minLabel="" maxLabel="" theme={theme} />)
    expect(screen.getByText('–')).toBeInTheDocument()
  })
  it('ranking: orders items by Borda points, ties by original order, with average positions', () => {
    render(<RankingResults items={['i', 'j', 'k']} points={[3, 0, 3]} avgPosition={[1.5, 3, 1.5]} theme={theme} />)
    const rows = screen.getAllByRole('listitem')
    expect(rows.map((r) => r.textContent)).toEqual([expect.stringContaining('i'), expect.stringContaining('k'), expect.stringContaining('j')])
    expect(rows[0]).toHaveTextContent('3 pts'); expect(rows[0]).toHaveTextContent('avg 1.5')
    expect(rows[2]).toHaveTextContent('0 pts')
  })
  it('ranking: copes with no responses yet (null averages)', () => {
    render(<RankingResults items={['a', 'b']} points={[0, 0]} avgPosition={[null, null]} theme={theme} />)
    expect(screen.getAllByRole('listitem')).toHaveLength(2)
    expect(screen.queryByText(/avg/)).not.toBeInTheDocument()
  })
})
