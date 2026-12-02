import { useState } from 'react'
import type { PublicSlide } from '@/types/participant'
import { Notice, SubmitButton, useSubmission, type PanelCtx } from './shared'

/** Word cloud (short, one line) and open-ended (longer, multi-line) share this panel. */
export function TextPanel({ slide, ctx }: { slide: Extract<PublicSlide, { type: 'word_cloud' | 'open_ended' }>; ctx: PanelCtx }) {
  const sub = useSubmission(ctx, slide.id)
  const [text, setText] = useState('')
  const { max_length, max_entries } = slide.config
  const remaining = max_entries - ctx.mine.count
  const full = remaining <= 0
  const locked = !ctx.open || full || sub.busy
  const sent = ctx.mine.payloads.map((p) => String((p as { text?: string }).text ?? ''))
  const isCloud = slide.type === 'word_cloud'

  const send = async () => {
    if (!text.trim()) return
    if (await sub.submit({ text })) setText('')
  }

  return (
    <div className="space-y-4">
      {!full && ctx.open && (
        <form onSubmit={(e) => { e.preventDefault(); void send() }} className="space-y-3" noValidate>
          <label htmlFor="answer" className="sr-only">Your answer</label>
          {isCloud ? (
            <input id="answer" value={text} maxLength={max_length} autoComplete="off" autoCapitalize="none" disabled={locked} placeholder="Type a word or short phrase"
              onChange={(e) => { setText(e.target.value); sub.clearError() }}
              className="w-full rounded-2xl border-2 border-ink-3 bg-ink-2 px-4 py-4 text-xl text-white placeholder:text-white/30 focus:border-lilac focus:outline-none" />
          ) : (
            <textarea id="answer" value={text} maxLength={max_length} rows={4} disabled={locked} placeholder="Type your answer"
              onChange={(e) => { setText(e.target.value); sub.clearError() }}
              className="w-full resize-none rounded-2xl border-2 border-ink-3 bg-ink-2 px-4 py-3.5 text-lg text-white placeholder:text-white/30 focus:border-lilac focus:outline-none" />
          )}
          <div className="flex justify-between text-xs text-white/50">
            <span>{max_entries > 1 ? `${remaining} of ${max_entries} left` : ''}</span><span>{text.length}/{max_length}</span>
          </div>
          {sub.error && <Notice tone="error">{sub.error}</Notice>}
          <SubmitButton busy={sub.busy} disabled={!text.trim()} onClick={() => void send()}>Send</SubmitButton>
        </form>
      )}
      {sent.length > 0 && (
        <section aria-label="Your answers" className="space-y-2">
          <h2 className="text-sm font-semibold text-white/60">You sent</h2>
          <ul className="flex flex-wrap gap-2">
            {sent.map((t, i) => <li key={i} className="max-w-full break-words rounded-xl bg-signal/30 px-3.5 py-2">{t}</li>)}
          </ul>
        </section>
      )}
      {full && <Notice tone="ok">{max_entries > 1 ? "That's all your answers for this question. Thank you!" : 'Your answer is in. Thank you!'}</Notice>}
    </div>
  )
}
