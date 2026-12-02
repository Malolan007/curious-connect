import { useState } from 'react'
import { ArrowDown, ArrowUp } from 'lucide-react'
import type { PublicSlide } from '@/types/participant'
import { cn } from '@/lib/utils'
import { Notice, SubmitButton, useSubmission, type PanelCtx } from './shared'

export function ScalePanel({ slide, ctx }: { slide: Extract<PublicSlide, { type: 'scale' }>; ctx: PanelCtx }) {
  const sub = useSubmission(ctx, slide.id)
  const [value, setValue] = useState<number | null>(null)
  const done = ctx.mine.count > 0
  const sentValue = (ctx.mine.payloads[0] as { value?: number } | undefined)?.value
  const shown = done ? sentValue : value
  const locked = done || !ctx.open || sub.busy
  const { min, max, min_label, max_label } = slide.config
  const values = Array.from({ length: max - min + 1 }, (_, i) => min + i)

  return (
    <div className="space-y-5">
      <div role="radiogroup" aria-label="Rating" className="grid grid-cols-5 gap-2.5 sm:gap-3">
        {values.map((v) => (
          <button key={v} type="button" role="radio" aria-checked={shown === v} disabled={locked && shown !== v}
            onClick={() => !locked && setValue(v)}
            className={cn('grid aspect-square place-items-center rounded-2xl border-2 font-display text-2xl font-bold transition-colors',
              shown === v ? 'border-lilac bg-signal/40' : 'border-ink-3 bg-ink-2', values.length > 5 && 'text-xl')}>
            {v}
          </button>
        ))}
      </div>
      <div className="flex justify-between gap-4 text-sm text-white/60"><span>{min_label}</span><span className="text-right">{max_label}</span></div>
      {done && <Notice tone="ok">Rating sent. Thank you!</Notice>}
      {sub.error && <Notice tone="error">{sub.error}</Notice>}
      {!done && <SubmitButton busy={sub.busy} disabled={value === null || !ctx.open} onClick={() => value !== null && void sub.submit({ value })}>Submit</SubmitButton>}
    </div>
  )
}

export function RankingPanel({ slide, ctx }: { slide: Extract<PublicSlide, { type: 'ranking' }>; ctx: PanelCtx }) {
  const sub = useSubmission(ctx, slide.id)
  const items = slide.config.items
  const [order, setOrder] = useState<number[]>(() => items.map((_, i) => i))
  const done = ctx.mine.count > 0
  const sentOrder = (ctx.mine.payloads[0] as { order?: number[] } | undefined)?.order
  const shown = done && sentOrder ? sentOrder : order
  const locked = done || !ctx.open || sub.busy

  const move = (pos: number, dir: -1 | 1) => setOrder((cur) => {
    const next = [...cur]; const to = pos + dir
    if (to < 0 || to >= next.length) return cur
    ;[next[pos], next[to]] = [next[to], next[pos]]
    return next
  })

  return (
    <div className="space-y-5">
      {!done && <p className="text-sm text-lilac">Use the arrows to put your favourite first.</p>}
      <ol className="space-y-2.5">
        {shown.map((idx, pos) => (
          <li key={idx} className="flex items-center gap-3 rounded-2xl border-2 border-ink-3 bg-ink-2 py-3 pl-4 pr-2">
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-signal/40 text-sm font-bold">{pos + 1}</span>
            <span className="min-w-0 flex-1 break-words text-lg">{items[idx]}</span>
            {!done && (
              <span className="flex shrink-0">
                <button type="button" disabled={locked || pos === 0} onClick={() => move(pos, -1)} aria-label={`Move ${items[idx]} up`} className="grid size-11 place-items-center rounded-xl disabled:opacity-25"><ArrowUp className="size-5" aria-hidden /></button>
                <button type="button" disabled={locked || pos === shown.length - 1} onClick={() => move(pos, 1)} aria-label={`Move ${items[idx]} down`} className="grid size-11 place-items-center rounded-xl disabled:opacity-25"><ArrowDown className="size-5" aria-hidden /></button>
              </span>
            )}
          </li>
        ))}
      </ol>
      {done && <Notice tone="ok">Your ranking is in. Thank you!</Notice>}
      {sub.error && <Notice tone="error">{sub.error}</Notice>}
      {!done && <SubmitButton busy={sub.busy} disabled={!ctx.open} onClick={() => void sub.submit({ order })}>Send ranking</SubmitButton>}
    </div>
  )
}
