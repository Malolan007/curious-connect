import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, ExternalLink, Eye, Loader2, Lock, Pencil, Plus, Rocket, Square, X } from 'lucide-react'
import { AddSlideDialog } from '@/components/admin/AddSlideDialog'
import { SaveStatus } from '@/components/admin/SaveStatus'
import { SlideList } from '@/components/admin/SlideList'
import { SlideEditor } from '@/components/activities/SlideEditor'
import { SlideSettings } from '@/components/activities/SlideSettings'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { PhonePreview } from '@/components/participant/PhonePreview'
import { SlideCanvas } from '@/components/presentation/SlideCanvas'
import { StageFrame } from '@/components/presentation/StageFrame'
import { useBuilder } from '@/hooks/useBuilder'
import { cn, errorMessage, formatPin } from '@/lib/utils'
import { createEvent, setEventStatus } from '@/services/eventService'

type Mode = 'edit' | 'preview'
type PreviewKind = 'screen' | 'phone'
type Panel = 'slides' | 'edit' | 'settings'

export default function PresentationBuilderPage() {
  const { presentationId } = useParams<{ presentationId: string }>()
  return presentationId ? <Builder key={presentationId} presentationId={presentationId} /> : null
}

function Builder({ presentationId }: { presentationId: string }) {
  const b = useBuilder(presentationId)
  const navigate = useNavigate()
  const [mode, setMode] = useState<Mode>('edit')
  const [previewKind, setPreviewKind] = useState<PreviewKind>('screen')
  const [panel, setPanel] = useState<Panel>('edit')
  const [addOpen, setAddOpen] = useState(false)
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [endOpen, setEndOpen] = useState(false)
  const [launching, setLaunching] = useState(false)
  const [launchError, setLaunchError] = useState<string | null>(null)

  if (b.loading) return <div className="grid h-dvh place-items-center"><Loader2 className="size-7 animate-spin text-signal" aria-label="Loading presentation" /></div>
  if (b.loadError || !b.meta) {
    return (
      <div className="grid h-dvh place-items-center px-4 text-center">
        <div>
          <p role="alert" className="font-semibold text-stop">{b.loadError ?? 'Could not load this presentation.'}</p>
          <Link to="/admin" className="btn-primary mt-4">Back to presentations</Link>
        </div>
      </div>
    )
  }

  const errors = b.selected ? (b.errorsById[b.selected.id] ?? {}) : {}
  const goBack = async () => { await b.flush(); navigate('/admin') }

  const launch = async () => {
    setLaunching(true); setLaunchError(null)
    try {
      if (!(await b.flush())) { setLaunchError('Fix the slides marked with a warning before launching.'); return }
      const { eventId } = await createEvent(presentationId)
      navigate(`/present/${eventId}`)
    } catch (e) { setLaunchError(errorMessage(e)) } finally { setLaunching(false) }
  }

  return (
    <div className="flex h-dvh flex-col bg-mist">
      {/* Top bar */}
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line bg-paper px-3 py-2 sm:px-4">
        <button type="button" onClick={() => void goBack()} className="rounded-lg p-2 text-ink/70 hover:bg-mist" aria-label="Back to presentations">
          <ArrowLeft className="size-5" aria-hidden />
        </button>
        <div className="min-w-[10rem] flex-1">
          <label htmlFor="presentation-title" className="sr-only">Presentation title</label>
          <input
            id="presentation-title" value={b.meta.title} maxLength={120} disabled={b.readOnly}
            onChange={(e) => b.setTitle(e.target.value)} onBlur={() => void b.commitTitle()}
            className="w-full rounded-lg border border-transparent bg-transparent px-2 py-1.5 font-display text-lg font-bold hover:border-line focus:border-signal focus:bg-paper"
          />
          <label htmlFor="presentation-description" className="sr-only">Presentation description</label>
          <input
            id="presentation-description" value={b.meta.description} maxLength={1000} disabled={b.readOnly} placeholder="Add a description"
            onChange={(e) => b.setDescription(e.target.value)} onBlur={() => void b.commitDescription()}
            className="w-full rounded-lg border border-transparent bg-transparent px-2 py-0.5 text-sm text-ink/70 placeholder:text-ink/40 hover:border-line focus:border-signal focus:bg-paper"
          />
        </div>
        <SaveStatus state={b.saveState} message={b.saveMessage} />
        <div role="group" aria-label="View" className="flex rounded-xl border border-line bg-mist p-0.5">
          {([['edit', 'Edit', Pencil], ['preview', 'Preview', Eye]] as const).map(([m, label, Icon]) => (
            <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)}
              className={cn('inline-flex items-center gap-1.5 rounded-[0.65rem] px-3 py-1.5 text-sm font-semibold', mode === m ? 'bg-paper text-signal shadow-sm' : 'text-ink/60 hover:text-ink')}>
              <Icon className="size-4" aria-hidden />{label}
            </button>
          ))}
        </div>
        <button type="button" onClick={() => void launch()} disabled={launching || b.readOnly || b.slides.length === 0} className="btn-primary">
          {launching ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Rocket className="size-4" aria-hidden />} Launch event
        </button>
      </header>

      {b.openEvent && (
        <div role="status" className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-warn/30 bg-warn/10 px-4 py-2 text-sm">
          <Lock className="size-4 text-warn" aria-hidden />
          <span className="flex-1">An event is in progress (PIN <strong>{formatPin(b.openEvent.pin)}</strong>). Slides are locked until it ends.</span>
          <Link to={`/present/${b.openEvent.id}`} className="btn-quiet"><ExternalLink className="size-4" aria-hidden /> Open display</Link>
          <button type="button" className="btn-quiet" onClick={() => setEndOpen(true)}><Square className="size-4" aria-hidden /> End event</button>
        </div>
      )}
      {(launchError || b.actionError) && (
        <div role="alert" className="flex items-start gap-3 border-b border-stop/30 bg-stop/10 px-4 py-2 text-sm text-stop">
          <span className="flex-1">{launchError ?? b.actionError}</span>
          <button type="button" aria-label="Dismiss" onClick={() => { setLaunchError(null); b.clearActionError() }}><X className="size-4" aria-hidden /></button>
        </div>
      )}

      {/* Small screens: switch between panels */}
      <div role="tablist" aria-label="Builder panels" className="grid grid-cols-3 border-b border-line bg-paper lg:hidden">
        {(['slides', 'edit', 'settings'] as const).map((p) => (
          <button key={p} role="tab" type="button" aria-selected={panel === p} onClick={() => setPanel(p)}
            className={cn('py-2.5 text-sm font-semibold capitalize', panel === p ? 'border-b-2 border-signal text-signal' : 'text-ink/60')}>{p === 'edit' ? 'Slide' : p}</button>
        ))}
      </div>

      <div className="grid min-h-0 flex-1 lg:grid-cols-[17rem_minmax(0,1fr)_19rem]">
        {/* Left: slides */}
        <aside aria-label="Slides" className={cn('min-h-0 flex-col border-r border-line bg-paper/60', panel === 'slides' ? 'flex' : 'hidden', 'lg:flex')}>
          <div className="min-h-0 flex-1 overflow-y-auto p-3">
            {b.slides.length === 0
              ? <p className="p-4 text-center text-sm text-ink/60">No slides yet.</p>
              : <SlideList
                  slides={b.slides} selectedId={b.selectedId} errorsById={b.errorsById} disabled={b.readOnly || b.busy}
                  onSelect={(id) => { b.selectSlide(id); setPanel('edit') }} onMove={(f, t) => void b.moveSlide(f, t)}
                  onDuplicate={(id) => void b.duplicateSlide(id)} onDelete={setDeleteId} />}
          </div>
          <div className="border-t border-line p-3">
            <button type="button" className="btn-primary w-full" onClick={() => setAddOpen(true)} disabled={b.readOnly || b.busy}>
              <Plus className="size-4" aria-hidden /> Add slide
            </button>
          </div>
        </aside>

        {/* Centre: editor or preview */}
        <main className={cn('min-h-0 overflow-y-auto', panel === 'edit' ? 'block' : 'hidden', 'lg:block')}>
          {!b.selected ? (
            <div className="grid h-full place-items-center p-8 text-center">
              <div>
                <p className="font-display text-xl font-bold">Add your first slide</p>
                <p className="mt-1 text-sm text-ink/60">Pick a question type or a content slide to get started.</p>
                <button type="button" className="btn-primary mt-4" onClick={() => setAddOpen(true)}><Plus className="size-4" aria-hidden /> Add slide</button>
              </div>
            </div>
          ) : mode === 'edit' ? (
            <fieldset disabled={b.readOnly} className="m-0 min-w-0 border-0 p-0">
              <SlideEditor slide={b.selected} errors={errors} onChange={(u) => b.edit(b.selected!.id, u)} onChangeType={(t) => b.changeType(b.selected!.id, t)} />
            </fieldset>
          ) : (
            <div className="mx-auto max-w-4xl p-4 sm:p-8">
              <div role="group" aria-label="Preview type" className="mx-auto mb-4 flex w-fit rounded-xl border border-line bg-mist p-0.5">
                {([['screen', 'Presenter screen'], ['phone', 'Phone']] as const).map(([k, label]) => (
                  <button key={k} type="button" aria-pressed={previewKind === k} onClick={() => setPreviewKind(k)}
                    className={cn('rounded-[0.65rem] px-3 py-1.5 text-sm font-semibold', previewKind === k ? 'bg-paper text-signal shadow-sm' : 'text-ink/60 hover:text-ink')}>{label}</button>
                ))}
              </div>
              {previewKind === 'screen'
                ? <StageFrame label={`Preview of slide: ${b.selected.title || 'Untitled'}`}><SlideCanvas slide={b.selected} /></StageFrame>
                : <PhonePreview slide={b.selected} />}
              <p className="mt-3 text-center text-sm text-ink/55">
                {previewKind === 'screen' ? 'Presenter screen preview. Live results appear here during an event.' : 'Phone preview. It cannot be used; participants answer on their own phones.'}
              </p>
            </div>
          )}
        </main>

        {/* Right: settings */}
        <aside aria-label="Slide settings" className={cn('min-h-0 overflow-y-auto border-l border-line bg-paper', panel === 'settings' ? 'block' : 'hidden', 'lg:block')}>
          {b.selected && (
            <fieldset disabled={b.readOnly} className="m-0 min-w-0 border-0 p-0">
              <SlideSettings slide={b.selected} errors={errors} onChange={(u) => b.edit(b.selected!.id, u)} />
            </fieldset>
          )}
        </aside>
      </div>

      <AddSlideDialog open={addOpen} onClose={() => setAddOpen(false)} onPick={(t) => void b.addSlide(t)} />
      <ConfirmDialog
        open={deleteId !== null} onClose={() => setDeleteId(null)} danger title="Delete this slide?"
        message="The slide and its settings will be removed. This cannot be undone." confirmLabel="Delete slide"
        onConfirm={async () => { if (deleteId) await b.deleteSlide(deleteId) }}
      />
      <ConfirmDialog
        open={endOpen} onClose={() => setEndOpen(false)} danger title="End this event?"
        message="Participants will no longer be able to join or respond. You can edit the slides again afterwards."
        confirmLabel="End event"
        onConfirm={async () => { if (b.openEvent) { await setEventStatus(b.openEvent.id, 'ended'); await b.refreshEvent() } }}
      />
    </div>
  )
}
