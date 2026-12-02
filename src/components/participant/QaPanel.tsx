import { useState } from 'react'
import { ThumbsUp } from 'lucide-react'
import { friendlyError } from '@/lib/participantErrors'
import { cn } from '@/lib/utils'
import { ParticipantApiError, voteQuestion } from '@/services/participantService'
import type { PublicSlide, QaQuestion } from '@/types/participant'
import { Notice, PREVIEW_TOKEN, SubmitButton, useSubmission, type PanelCtx } from './shared'

export function QaPanel({ slide, ctx, questions }: { slide: Extract<PublicSlide, { type: 'qa' }>; ctx: PanelCtx; questions: QaQuestion[] }) {
  const sub = useSubmission(ctx, slide.id)
  const [text, setText] = useState('')
  const [anonymous, setAnonymous] = useState(false)
  const [voteError, setVoteError] = useState<string | null>(null)
  const [voting, setVoting] = useState<string | null>(null)
  const canChooseAnon = slide.config.allow_anonymous && ctx.name !== null
  const mustHaveName = !slide.config.allow_anonymous && ctx.name === null
  const askedAll = ctx.mine.count >= 5

  const ask = async () => {
    if (!text.trim()) return
    if (await sub.submit({ text, anonymous: canChooseAnon ? anonymous : slide.config.allow_anonymous })) setText('')
  }
  const vote = async (q: QaQuestion) => {
    if (ctx.token === PREVIEW_TOKEN) { setVoteError('This is only a preview.'); return }
    setVoting(q.id); setVoteError(null)
    try { await voteQuestion(ctx.token, q.id); await ctx.refresh() }
    catch (e) { setVoteError(friendlyError(e instanceof ParticipantApiError ? e.code : 'unexpected')); await ctx.refresh() }
    finally { setVoting(null) }
  }

  return (
    <div className="space-y-6">
      {ctx.open && !askedAll && !mustHaveName && (
        <form onSubmit={(e) => { e.preventDefault(); void ask() }} className="space-y-3" noValidate>
          <label htmlFor="question" className="sr-only">Your question</label>
          <textarea id="question" rows={3} value={text} maxLength={slide.config.max_length} placeholder="Type your question"
            onChange={(e) => { setText(e.target.value); sub.clearError() }}
            className="w-full resize-none rounded-2xl border-2 border-ink-3 bg-ink-2 px-4 py-3.5 text-lg text-white placeholder:text-white/30 focus:border-lilac focus:outline-none" />
          <div className="flex items-center justify-between gap-3 text-xs text-white/50">
            {canChooseAnon
              ? <label className="flex items-center gap-2 text-sm text-white/80"><input type="checkbox" checked={anonymous} onChange={(e) => setAnonymous(e.target.checked)} className="size-4 accent-[var(--color-signal)]" /> Ask anonymously</label>
              : <span>{slide.config.allow_anonymous ? 'Asked anonymously' : 'Your name is shown'}</span>}
            <span>{text.length}/{slide.config.max_length}</span>
          </div>
          {sub.error && <Notice tone="error">{sub.error}</Notice>}
          <SubmitButton busy={sub.busy} disabled={!text.trim()} onClick={() => void ask()}>Send question</SubmitButton>
        </form>
      )}
      {mustHaveName && <Notice tone="warn">This session needs your name to ask questions. Leave and rejoin with a name. You can still upvote.</Notice>}
      {askedAll && <Notice tone="info">You have asked the maximum of 5 questions.</Notice>}
      {voteError && <Notice tone="error">{voteError}</Notice>}

      <section aria-label="Questions">
        <h2 className="mb-3 text-sm font-semibold text-white/60">{questions.length === 0 ? 'No questions yet. Be the first!' : 'Most popular first'}</h2>
        <ul className="space-y-3">
          {questions.map((q) => (
            <li key={q.id} className="flex items-start gap-3 rounded-2xl border-2 border-ink-3 bg-ink-2 p-4">
              <div className="min-w-0 flex-1">
                <p className="break-words text-lg leading-snug">{q.text}</p>
                <p className="mt-1 text-xs text-white/50">{q.author ?? 'Anonymous'}{q.mine ? ' (you)' : ''}</p>
              </div>
              <button type="button" onClick={() => void vote(q)} disabled={q.mine || q.voted || !ctx.open || voting !== null}
                aria-label={`Upvote: ${q.text}. ${q.upvotes} votes`}
                className={cn('flex shrink-0 flex-col items-center rounded-xl px-3 py-2 text-sm font-bold disabled:cursor-default', q.voted ? 'bg-signal/40 text-lilac' : 'bg-white/10 disabled:opacity-60')}>
                <ThumbsUp className="size-5" aria-hidden />{q.upvotes}
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
