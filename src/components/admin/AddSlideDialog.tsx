import { Dialog } from '@/components/common/Dialog'
import { SLIDE_META } from '@/lib/slideMeta'
import { CONTENT_SLIDE_TYPES, INTERACTIVE_SLIDE_TYPES, type SlideType } from '@/types/slides'

function Group({ title, types, onPick }: { title: string; types: SlideType[]; onPick: (t: SlideType) => void }) {
  return (
    <section>
      <h3 className="mb-2 text-sm font-semibold text-ink/60">{title}</h3>
      <ul className="grid gap-2 sm:grid-cols-2">
        {types.map((t) => {
          const { label, hint, icon: Icon } = SLIDE_META[t]
          return (
            <li key={t}>
              <button type="button" onClick={() => onPick(t)} className="flex h-full w-full items-start gap-3 rounded-2xl border border-line bg-paper p-3 text-left hover:border-signal hover:bg-signal-soft">
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-signal-soft text-signal"><Icon className="size-5" aria-hidden /></span>
                <span><span className="block text-sm font-semibold">{label}</span><span className="block text-xs text-ink/60">{hint}</span></span>
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

export function AddSlideDialog({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (t: SlideType) => void }) {
  const pick = (t: SlideType) => { onClose(); onPick(t) }
  return (
    <Dialog open={open} onClose={onClose} title="Add a slide">
      <div className="space-y-5">
        <Group title="Interactive" types={INTERACTIVE_SLIDE_TYPES} onPick={pick} />
        <Group title="Content" types={CONTENT_SLIDE_TYPES} onPick={pick} />
      </div>
    </Dialog>
  )
}
