import type { ParticipantState } from '@/types/participant'
import { ChoicePanel } from './ChoicePanel'
import { QaPanel } from './QaPanel'
import { QuizResultCard } from './QuizResultCard'
import { RankingPanel, ScalePanel } from './ScaleRankingPanels'
import { Notice, type PanelCtx } from './shared'
import { TextPanel } from './TextPanel'

/** Renders the active slide for a participant, keyed by slide so inputs reset when the slide changes. */
export function ActivityScreen({ state, token, clockOffsetMs, refresh }: {
  state: ParticipantState; token: string; clockOffsetMs: number; refresh: () => Promise<void>
}) {
  const slide = state.slide
  if (!slide) return <Notice>Waiting for the first question…</Notice>
  const open = state.event.status === 'live' && state.event.phase === 'open'
  const ctx: PanelCtx = {
    token, open, mine: state.mine ?? { count: 0, payloads: [] }, name: state.me.name,
    phaseOpenedAt: state.event.phase_opened_at, clockOffsetMs, refresh,
  }
  const interactive = !['heading', 'text', 'image'].includes(slide.type)

  return (
    <div key={slide.id} className="space-y-5">
      {slide.title.trim() && <h1 className="font-display text-3xl font-bold leading-tight">{slide.title}</h1>}

      {slide.type === 'heading' && slide.config.subtitle && <p className="text-lg text-white/70">{slide.config.subtitle}</p>}
      {slide.type === 'text' && <p className="whitespace-pre-line text-lg leading-relaxed text-white/85">{slide.config.body}</p>}
      {slide.type === 'image' && slide.config.url.trim() && (
        <figure><img src={slide.config.url.trim()} alt={slide.config.caption || ''} className="w-full rounded-2xl" />
          {slide.config.caption && <figcaption className="mt-2 text-sm text-white/60">{slide.config.caption}</figcaption>}</figure>
      )}

      {interactive && state.event.phase === 'closed' && <Notice tone="warn">Submissions are closed.</Notice>}
      {slide.type === 'quiz' && state.result && <QuizResultCard result={state.result} options={slide.config.options} />}
      {interactive && state.event.phase === 'revealed' && !(slide.type === 'quiz' && state.result) && <Notice>The presenter is showing the results on the main screen.</Notice>}
      {!interactive && <p className="text-sm text-white/40">Look at the main screen.</p>}

      {(slide.type === 'poll' || slide.type === 'multi_poll' || slide.type === 'quiz') && <ChoicePanel slide={slide} ctx={ctx} />}
      {(slide.type === 'word_cloud' || slide.type === 'open_ended') && <TextPanel slide={slide} ctx={ctx} />}
      {slide.type === 'qa' && <QaPanel slide={slide} ctx={ctx} questions={state.questions ?? []} />}
      {slide.type === 'scale' && <ScalePanel slide={slide} ctx={ctx} />}
      {slide.type === 'ranking' && <RankingPanel slide={slide} ctx={ctx} />}
    </div>
  )
}
