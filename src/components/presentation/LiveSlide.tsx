import { useEffect, useState } from 'react'
import { Timer } from 'lucide-react'
import type { Slide, SlideConfigMap } from '@/lib/slideConfig'
import type { Leaderboard, SlideResults } from '@/types/results'
import { cn } from '@/lib/utils'
import { SlideBackdrop } from './SlideBackdrop'
import { SlideCanvas } from './SlideCanvas'
import { THEMES } from './slideTheme'
import { BarResults } from './results/BarResults'
import { LeaderboardView } from './results/Leaderboard'
import { OpenEndedResults, QaResults } from './results/FeedResults'
import { RankingResults, ScaleResults } from './results/ScaleRankingResults'
import { WordCloudView } from './results/WordCloudView'

function QuizTimer({ results, limit, offsetMs }: { results: SlideResults; limit: number; offsetMs: number }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(t) }, [])
  if (!results.phase_opened_at || results.phase !== 'open') return null
  const left = Math.max(0, Math.ceil(limit - (now + offsetMs - Date.parse(results.phase_opened_at)) / 1000))
  return (
    <p className="flex items-center gap-[1cqw] font-display text-[5cqw] font-bold tabular-nums text-lilac" role="timer" aria-label={`${left} seconds left`}>
      <Timer className="size-[4.5cqw]" aria-hidden />{left}
    </p>
  )
}

interface Props {
  slide: Slide
  results: SlideResults | null
  /** Quiz only: shown beside the answer distribution once the answer is revealed. */
  leaderboard?: Leaderboard | null
  clockOffsetMs: number
  moderating: boolean
  onRemove: (responseId: string) => void
}

const PHASE_TEXT = { open: 'Accepting responses', closed: 'Submissions closed', revealed: 'Results revealed', hidden: '' } as const

/** The presenter's big-screen view of one slide: content slides as designed, interactive slides with live results. */
export function LiveSlide({ slide, results, leaderboard = null, clockOffsetMs, moderating, onRemove }: Props) {
  if (['heading', 'text', 'image'].includes(slide.type)) return <SlideCanvas slide={slide} />

  const theme = THEMES[slide.config.design?.background ?? 'navy']
  // Results can lag one refresh behind a slide change: ignore any that belong to another slide.
  const ready = results !== null && results.slide_id === slide.id && results.type === slide.type
  const title = slide.title.trim() || 'Untitled'

  let body: React.ReactNode = <p className={cn('m-auto text-[2.4cqw]', theme.muted)}>Loading results…</p>
  if (ready && results) {
    const r = results
    switch (r.type) {
      case 'poll': case 'multi_poll': {
        const c = slide.config as SlideConfigMap['poll']
        body = <BarResults options={c.options} counts={r.data.counts} total={r.type === 'multi_poll' ? r.respondents : r.responses} theme={theme} />
        break
      }
      case 'quiz': {
        const c = slide.config as SlideConfigMap['quiz']
        // Distribution is shown only once the answer is revealed; until then the audience sees a count.
        body = r.data.correct !== null
          ? (
            <div className="flex min-h-0 flex-1 gap-[3cqw]">
              <div className="flex min-h-0 min-w-0 flex-1 flex-col"><BarResults options={c.options} counts={r.data.counts} total={r.responses} theme={theme} correct={r.data.correct} /></div>
              {leaderboard && <LeaderboardView board={leaderboard} theme={theme} />}
            </div>
          )
          : (
            <div className="m-auto text-center">
              <p className="font-display text-[9cqw] font-bold leading-none tabular-nums">{r.responses}</p>
              <p className={cn('mt-[1cqw] text-[2.4cqw]', theme.muted)}>{r.phase === 'open' ? 'answers so far' : 'answers received. Reveal to show the result.'}</p>
            </div>
          )
        break
      }
      case 'word_cloud': body = <WordCloudView words={r.data.words} theme={theme} />; break
      case 'open_ended': body = <OpenEndedResults items={r.data.items} theme={theme} moderating={moderating} onRemove={onRemove} />; break
      case 'qa': body = <QaResults items={r.data.items} theme={theme} moderating={moderating} onRemove={onRemove} />; break
      case 'scale': {
        const c = slide.config as SlideConfigMap['scale']
        body = <ScaleResults min={r.data.min} max={r.data.max} counts={r.data.counts} average={r.data.average} minLabel={c.min_label} maxLabel={c.max_label} theme={theme} />
        break
      }
      case 'ranking': {
        const c = slide.config as SlideConfigMap['ranking']
        body = <RankingResults items={c.items} points={r.data.points} avgPosition={r.data.avg_position} theme={theme} />
        break
      }
      default: break
    }
  }

  const description = 'description' in slide.config ? (slide.config as { description?: string }).description : ''
  return (
    <div className={cn('absolute inset-0 isolate flex flex-col p-[4.5cqw]', theme.surface)}>
      <SlideBackdrop design={slide.config.design} />
      <div className="flex items-start justify-between gap-[3cqw]">
        <h2 className="font-display text-[4.2cqw] font-bold leading-[1.1]">{title}</h2>
        {slide.type === 'quiz' && ready && results && <QuizTimer results={results} limit={(slide.config as SlideConfigMap['quiz']).time_limit} offsetMs={clockOffsetMs} />}
      </div>
      {description && <p className={cn('mt-[1cqw] text-[2cqw]', theme.muted)}>{description}</p>}
      <div className="mt-[2cqw] flex min-h-0 flex-1 flex-col">{body}</div>
      <p className={cn('pt-[2cqw] text-[1.7cqw]', theme.muted)} aria-live="polite">
        {ready && results ? `${results.responses} ${results.responses === 1 ? 'response' : 'responses'} · ${PHASE_TEXT[results.phase]}` : ''}
      </p>
    </div>
  )
}
