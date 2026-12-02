import { Link } from 'react-router-dom'
import { Copy, ExternalLink, Pencil, Square, Trash2, Users } from 'lucide-react'
import { ExportMenu } from '@/components/common/ExportMenu'
import type { PresentationSummary } from '@/services/presentationService'
import { cn, formatPin } from '@/lib/utils'
import type { EventStatus } from '@/types/events'

const STATUS: Record<EventStatus, { label: string; cls: string }> = {
  lobby: { label: 'Waiting to start', cls: 'bg-warn/15 text-warn' },
  live: { label: 'Live', cls: 'bg-go/15 text-go' },
  paused: { label: 'Paused', cls: 'bg-warn/15 text-warn' },
  ended: { label: 'Ended', cls: 'bg-line text-ink/60' },
}

export function PresentationCard({ p, onDuplicate, onDelete, onEndEvent }: {
  p: PresentationSummary
  onDuplicate: () => void
  onDelete: () => void
  onEndEvent: () => void
}) {
  const ev = p.event
  return (
    <li className="flex flex-col rounded-3xl border border-line bg-paper p-5">
      <div className="flex-1">
        <h2 className="font-display text-lg font-bold leading-snug">{p.title}</h2>
        {p.description && <p className="mt-1 line-clamp-2 text-sm text-ink/60">{p.description}</p>}
        <p className="mt-3 text-xs text-ink/55">
          {p.slideCount} {p.slideCount === 1 ? 'slide' : 'slides'} · Updated {new Date(p.updated_at).toLocaleDateString()}
        </p>
        {ev && (
          <div className="mt-3 rounded-2xl bg-mist p-3 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className={cn('rounded-full px-2.5 py-0.5 text-xs font-semibold', STATUS[ev.status].cls)}>{STATUS[ev.status].label}</span>
              <span className="inline-flex items-center gap-1 text-ink/70"><Users className="size-4" aria-hidden />{ev.participants}<span className="sr-only"> participants</span></span>
            </div>
            <p className="mt-2 text-ink/70">PIN <strong className="font-display text-base tracking-wider text-ink">{formatPin(ev.pin)}</strong></p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Link to={`/present/${ev.id}`} className="btn-quiet !px-3 !py-1.5"><ExternalLink className="size-4" aria-hidden /> Open display</Link>
              <ExportMenu eventId={ev.id} pin={ev.pin} buttonClass="btn-quiet !px-3 !py-1.5" />
              <button type="button" onClick={onEndEvent} className="btn-quiet !px-3 !py-1.5"><Square className="size-4" aria-hidden /> End</button>
            </div>
          </div>
        )}
        {!ev && p.lastEnded && (
          <div className="mt-3 flex items-center justify-between gap-2 rounded-2xl bg-mist p-3 text-sm">
            <span className="text-ink/70">
              Last event {p.lastEnded.ended_at ? `ended ${new Date(p.lastEnded.ended_at).toLocaleDateString()}` : 'ended'}
            </span>
            <ExportMenu eventId={p.lastEnded.id} pin={p.lastEnded.pin} buttonClass="btn-quiet !px-3 !py-1.5" />
          </div>
        )}
      </div>
      <div className="mt-4 flex items-center gap-2">
        <Link to={`/admin/presentations/${p.id}`} className="btn-primary flex-1"><Pencil className="size-4" aria-hidden /> {ev ? 'View' : 'Edit'}</Link>
        <button type="button" onClick={onDuplicate} className="btn-quiet" aria-label={`Duplicate ${p.title}`} title="Duplicate"><Copy className="size-4" aria-hidden /></button>
        <button type="button" onClick={onDelete} className="btn-quiet hover:!bg-stop/10 hover:!text-stop" aria-label={`Delete ${p.title}`} title="Delete"><Trash2 className="size-4" aria-hidden /></button>
      </div>
    </li>
  )
}
