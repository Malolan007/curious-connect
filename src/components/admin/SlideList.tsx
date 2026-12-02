import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { Copy, GripVertical, Trash2, TriangleAlert } from 'lucide-react'
import type { Slide, SlideErrors } from '@/lib/slideConfig'
import { SLIDE_META } from '@/lib/slideMeta'
import { cn } from '@/lib/utils'
import { SlideCanvas } from '@/components/presentation/SlideCanvas'
import { StageFrame } from '@/components/presentation/StageFrame'

interface ItemProps {
  slide: Slide; index: number; selected: boolean; invalid: boolean; disabled: boolean
  onSelect: () => void; onDuplicate: () => void; onDelete: () => void
}

function SortableSlide({ slide, index, selected, invalid, disabled, onSelect, onDuplicate, onDelete }: ItemProps) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id: slide.id, disabled })
  const Icon = SLIDE_META[slide.type].icon
  const label = `Slide ${index + 1}: ${slide.title.trim() || SLIDE_META[slide.type].label}`

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn('group relative rounded-2xl border p-2', selected ? 'border-signal bg-signal-soft' : 'border-line bg-paper hover:border-lilac', isDragging && 'z-10 shadow-xl')}
    >
      <div className="flex items-start gap-1.5">
        <div className="flex w-6 shrink-0 flex-col items-center gap-1 pt-1 text-xs font-semibold text-ink/55">
          <span aria-hidden>{index + 1}</span>
          <button
            ref={setActivatorNodeRef} type="button" disabled={disabled} {...attributes} {...listeners}
            aria-label={`Reorder slide ${index + 1}. Press space, then use arrow keys.`}
            className="cursor-grab touch-none rounded p-0.5 text-ink/40 hover:text-ink active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-30"
          >
            <GripVertical className="size-4" aria-hidden />
          </button>
        </div>
        <button type="button" onClick={onSelect} aria-current={selected ? 'true' : undefined} aria-label={label} className="min-w-0 flex-1 rounded-xl text-left">
          <StageFrame><SlideCanvas slide={slide} /></StageFrame>
          <span className="mt-1.5 flex items-center gap-1.5 text-xs text-ink/70">
            <Icon className="size-3.5 shrink-0" aria-hidden />
            <span className="truncate">{slide.title.trim() || SLIDE_META[slide.type].label}</span>
            {invalid && <TriangleAlert className="ml-auto size-3.5 shrink-0 text-stop" aria-label="This slide has errors" />}
          </span>
        </button>
      </div>
      <div className={cn('absolute right-3 top-3 hidden gap-1 group-focus-within:flex group-hover:flex', selected && 'flex')}>
        <button type="button" onClick={onDuplicate} disabled={disabled} aria-label={`Duplicate slide ${index + 1}`}
          className="rounded-lg bg-paper/95 p-1.5 text-ink/70 shadow-sm ring-1 ring-line hover:text-signal disabled:opacity-40"><Copy className="size-3.5" aria-hidden /></button>
        <button type="button" onClick={onDelete} disabled={disabled} aria-label={`Delete slide ${index + 1}`}
          className="rounded-lg bg-paper/95 p-1.5 text-ink/70 shadow-sm ring-1 ring-line hover:text-stop disabled:opacity-40"><Trash2 className="size-3.5" aria-hidden /></button>
      </div>
    </li>
  )
}

interface ListProps {
  slides: Slide[]; selectedId: string | null; errorsById: Record<string, SlideErrors>; disabled: boolean
  onSelect: (id: string) => void; onMove: (from: number, to: number) => void
  onDuplicate: (id: string) => void; onDelete: (id: string) => void
}

export function SlideList({ slides, selectedId, errorsById, disabled, onSelect, onMove, onDuplicate, onDelete }: ListProps) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return
    onMove(slides.findIndex((s) => s.id === active.id), slides.findIndex((s) => s.id === over.id))
  }
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <SortableContext items={slides.map((s) => s.id)} strategy={verticalListSortingStrategy}>
        <ul className="space-y-2.5" aria-label="Slides">
          {slides.map((s, i) => (
            <SortableSlide
              key={s.id} slide={s} index={i} selected={s.id === selectedId} disabled={disabled}
              invalid={Object.keys(errorsById[s.id] ?? {}).length > 0}
              onSelect={() => onSelect(s.id)} onDuplicate={() => onDuplicate(s.id)} onDelete={() => onDelete(s.id)}
            />
          ))}
        </ul>
      </SortableContext>
    </DndContext>
  )
}
