import { useState } from 'react'
import { Check, Timer } from 'lucide-react'
import type { PublicSlide } from '@/types/participant'
import { Notice, SubmitButton, optionButtonClass, useRemainingSeconds, useSubmission, type PanelCtx } from './shared'

type ChoiceSlide = Extract<PublicSlide, { type: 'poll' | 'multi_poll' | 'quiz' }>

export function ChoicePanel({ slide, ctx }: { slide: ChoiceSlide; ctx: PanelCtx }) {
  const sub = useSubmission(ctx, slide.id)
  const [selected, setSelected] = useState<number[]>([])
  const done = ctx.mine.count > 0
  const sent = ctx.mine.payloads[0] as { option?: number; options?: number[] } | undefined
  const remaining = useRemainingSeconds(ctx, slide.type === 'quiz' ? slide.config.time_limit : 0)
  const timeUp = slide.type === 'quiz' && remaining !== null && remaining <= 0
  const locked = done || !ctx.open || sub.busy || timeUp
  const multiLimit = slide.type === 'multi_poll' ? (slide.config.max_choices ?? slide.config.options.length) : 1
  const chosen = done ? (slide.type === 'multi_poll' ? (sent?.options ?? []) : sent?.option !== undefined ? [sent.option] : []) : selected

  const tap = (i: number) => {
    if (locked) return
    if (slide.type === 'quiz') { void sub.submit({ option: i }); setSelected([i]); return }   // quiz: tap to lock in
    if (slide.type === 'poll') { setSelected([i]); return }
    setSelected((cur) => cur.includes(i) ? cur.filter((x) => x !== i) : cur.length < multiLimit ? [...cur, i] : cur)
  }
  const send = () => void sub.submit(slide.type === 'multi_poll' ? { options: [...selected].sort((a, b) => a - b) } : { option: selected[0] })

  return (
    <div className="space-y-5">
      {slide.config.description && <p className="text-white/70">{slide.config.description}</p>}
      {slide.type === 'quiz' && !done && remaining !== null && ctx.open && (
        <p className="flex items-center gap-2 font-display text-2xl font-bold text-lilac" aria-live="off">
          <Timer className="size-6" aria-hidden />{Math.ceil(remaining)}<span className="sr-only"> seconds left</span>
        </p>
      )}
      {slide.type === 'multi_poll' && !done && <p className="text-sm text-lilac">Choose up to {multiLimit}.</p>}
      <ul className="space-y-3">
        {slide.config.options.map((o, i) => {
          const isOn = chosen.includes(i)
          return (
            <li key={i}>
              <button type="button" onClick={() => tap(i)} disabled={locked && !isOn} aria-pressed={isOn} className={optionButtonClass(isOn, locked)}>
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-white/10 text-sm font-bold">{String.fromCharCode(65 + i)}</span>
                <span className="min-w-0 flex-1 break-words">{o}</span>
                {isOn && <Check className="size-5 shrink-0 text-lilac" aria-hidden />}
              </button>
            </li>
          )
        })}
      </ul>
      {done && <Notice tone="ok">{slide.type === 'quiz' ? 'Answer locked in. Watch the main screen for results.' : 'Your answer is in. Thank you!'}</Notice>}
      {!done && timeUp && ctx.open && <Notice tone="warn">Time is up for this question.</Notice>}
      {sub.error && <Notice tone="error">{sub.error}</Notice>}
      {!done && slide.type !== 'quiz' && (
        <SubmitButton busy={sub.busy} disabled={selected.length === 0 || !ctx.open} onClick={send}>Submit</SubmitButton>
      )}
    </div>
  )
}
