import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Loader2, Plus, Presentation as PresentationIcon } from 'lucide-react'
import { NewPresentationDialog } from '@/components/admin/NewPresentationDialog'
import { PresentationCard } from '@/components/admin/PresentationCard'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { errorMessage } from '@/lib/utils'
import { setEventStatus } from '@/services/eventService'
import {
  createPresentation, deletePresentation, duplicatePresentation, listPresentations, type PresentationSummary,
} from '@/services/presentationService'

const REFRESH_MS = 15_000

export default function DashboardPage() {
  const navigate = useNavigate()
  const [rows, setRows] = useState<PresentationSummary[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [newOpen, setNewOpen] = useState(false)
  const [toDelete, setToDelete] = useState<PresentationSummary | null>(null)
  const [toEnd, setToEnd] = useState<PresentationSummary | null>(null)

  const refresh = useCallback(async () => {
    try { setRows(await listPresentations()); setError(null) } catch (e) { setError(errorMessage(e)) }
  }, [])

  useEffect(() => { void refresh() }, [refresh])
  // keep participant counts and event status fresh while an event is running
  const hasEvent = rows?.some((r) => r.event) ?? false
  useEffect(() => {
    if (!hasEvent) return
    const t = setInterval(() => { if (document.visibilityState === 'visible') void refresh() }, REFRESH_MS)
    return () => clearInterval(t)
  }, [hasEvent, refresh])

  const duplicate = async (p: PresentationSummary) => {
    setActionError(null)
    try { await duplicatePresentation(p.id); await refresh() } catch (e) { setActionError(errorMessage(e)) }
  }

  return (
    <section aria-labelledby="dash-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 id="dash-title" className="font-display text-3xl font-bold">Your presentations</h1>
        <button type="button" className="btn-primary" onClick={() => setNewOpen(true)}><Plus className="size-4" aria-hidden /> New presentation</button>
      </div>

      {actionError && <p role="alert" className="mt-4 rounded-xl border border-stop/30 bg-stop/10 p-3 text-sm text-stop">{actionError}</p>}

      <div className="mt-6">
        {rows === null && !error && <Loader2 className="size-6 animate-spin text-signal" aria-label="Loading presentations" />}
        {error && (
          <p role="alert" className="rounded-xl border border-stop/30 bg-stop/10 p-4 text-sm text-stop">
            Could not load presentations: {error}{' '}
            <button type="button" className="font-semibold underline" onClick={() => void refresh()}>Try again</button>
          </p>
        )}
        {rows && rows.length === 0 && (
          <div className="rounded-3xl border border-dashed border-line bg-paper p-10 text-center">
            <PresentationIcon className="mx-auto size-8 text-signal" aria-hidden />
            <p className="mt-3 font-semibold">Create your first presentation</p>
            <p className="mt-1 text-sm text-ink/60">Add polls, word clouds and quizzes, then launch it for your audience.</p>
            <button type="button" className="btn-primary mt-4" onClick={() => setNewOpen(true)}><Plus className="size-4" aria-hidden /> New presentation</button>
          </div>
        )}
        {rows && rows.length > 0 && (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {rows.map((p) => (
              <PresentationCard key={p.id} p={p} onDuplicate={() => void duplicate(p)} onDelete={() => setToDelete(p)} onEndEvent={() => setToEnd(p)} />
            ))}
          </ul>
        )}
      </div>

      <NewPresentationDialog
        open={newOpen} onClose={() => setNewOpen(false)}
        onCreate={async (v) => { const id = await createPresentation(v); navigate(`/admin/presentations/${id}`) }}
      />
      <ConfirmDialog
        open={toDelete !== null} onClose={() => setToDelete(null)} danger title="Delete this presentation?"
        message={`"${toDelete?.title ?? ''}", its slides and any event data will be permanently deleted.`} confirmLabel="Delete presentation"
        onConfirm={async () => { if (toDelete) { await deletePresentation(toDelete.id); await refresh() } }}
      />
      <ConfirmDialog
        open={toEnd !== null} onClose={() => setToEnd(null)} danger title="End this event?"
        message="Participants will no longer be able to join or respond."
        confirmLabel="End event"
        onConfirm={async () => { if (toEnd?.event) { await setEventStatus(toEnd.event.id, 'ended'); await refresh() } }}
      />
    </section>
  )
}
