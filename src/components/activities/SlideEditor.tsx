import { useId } from 'react'
import type { Slide, SlideConfigMap, SlideErrors } from '@/lib/slideConfig'
import { SLIDE_META } from '@/lib/slideMeta'
import { CONTENT_SLIDE_TYPES, INTERACTIVE_SLIDE_TYPES, type SlideType } from '@/types/slides'
import { ListField, NumberField, TextField } from './fields'

export interface EditorProps {
  slide: Slide
  errors: SlideErrors
  onChange: (update: (s: Slide) => Slide) => void
  onChangeType: (type: SlideType) => void
}

/** Shallow-merge into a slide's config. The caller guarantees the keys fit the slide's type. */
export function patchConfig(onChange: EditorProps['onChange'], patch: Record<string, unknown>) {
  onChange((s) => ({ ...s, config: { ...s.config, ...patch } }) as Slide)
}

export function SlideEditor({ slide, errors, onChange, onChangeType }: EditorProps) {
  const typeId = useId()
  const meta = SLIDE_META[slide.type]
  const cfg = (patch: Record<string, unknown>) => patchConfig(onChange, patch)
  const isQuestion = INTERACTIVE_SLIDE_TYPES.includes(slide.type)
  const Icon = meta.icon

  return (
    <div className="mx-auto max-w-2xl space-y-6 p-4 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-signal-soft text-signal"><Icon className="size-5" aria-hidden /></span>
          <div>
            <p className="font-semibold">{meta.label}</p>
            <p className="text-xs text-ink/55">{meta.hint}</p>
          </div>
        </div>
        <div>
          <label htmlFor={typeId} className="sr-only">Slide type</label>
          <select id={typeId} value={slide.type} onChange={(e) => onChangeType(e.target.value as SlideType)} className="field w-auto">
            <optgroup label="Interactive">
              {INTERACTIVE_SLIDE_TYPES.map((t) => <option key={t} value={t}>{SLIDE_META[t].label}</option>)}
            </optgroup>
            <optgroup label="Content">
              {CONTENT_SLIDE_TYPES.map((t) => <option key={t} value={t}>{SLIDE_META[t].label}</option>)}
            </optgroup>
          </select>
        </div>
      </div>

      <TextField
        label={isQuestion ? 'Question' : 'Title'} large maxLength={300} value={slide.title}
        error={errors.title} onChange={(title) => onChange((s) => ({ ...s, title }) as Slide)}
        placeholder={isQuestion ? 'Type your question' : 'Type a title'}
      />

      {slide.type === 'heading' && (
        <TextField label="Subtitle (optional)" value={slide.config.subtitle} maxLength={300} error={errors['config.subtitle']} onChange={(subtitle) => cfg({ subtitle })} />
      )}
      {slide.type === 'text' && (
        <TextField label="Text" multiline value={slide.config.body} maxLength={5000} error={errors['config.body']} onChange={(body) => cfg({ body })} />
      )}
      {slide.type === 'image' && (
        <>
          <TextField label="Image address" value={slide.config.url} placeholder="https://…" error={errors['config.url']} hint="A public https:// link to a picture." onChange={(url) => cfg({ url })} />
          <TextField label="Caption (optional)" value={slide.config.caption} maxLength={300} error={errors['config.caption']} onChange={(caption) => cfg({ caption })} />
        </>
      )}

      {(slide.type === 'poll' || slide.type === 'multi_poll' || slide.type === 'quiz') && (() => {
        const c = slide.config as SlideConfigMap['poll']
        return (
          <>
            <TextField label="Description (optional)" value={c.description} maxLength={500} error={errors['config.description']} onChange={(description) => cfg({ description })} />
            <TextField label="Image address (optional)" value={c.image_url} placeholder="https://…" error={errors['config.image_url']} onChange={(image_url) => cfg({ image_url })} />
            <ListField
              label="Answer options" values={c.options} min={2} max={10} errors={errors} path="config.options"
              addLabel="Add option" placeholder={(i) => `Option ${i + 1}`} onChange={(options) => cfg({ options })}
              correct={slide.type === 'quiz'
                ? { index: slide.answer, error: errors.answer, onChange: (i) => onChange((s) => ({ ...s, answer: i < 0 ? null : i }) as Slide) }
                : undefined}
            />
            {slide.type === 'quiz' && <p className="text-xs text-ink/55">Select the radio button next to the correct answer. Participants never see it until you reveal results.</p>}
          </>
        )
      })()}

      {slide.type === 'ranking' && (
        <ListField label="Items to rank" values={slide.config.items} min={2} max={10} errors={errors} path="config.items"
          addLabel="Add item" placeholder={(i) => `Item ${i + 1}`} onChange={(items) => cfg({ items })} />
      )}

      {slide.type === 'scale' && (
        <div className="grid gap-4 sm:grid-cols-2">
          <NumberField label="Lowest value" value={slide.config.min} min={0} max={10} error={errors['config.min']} onChange={(min) => cfg({ min })} />
          <NumberField label="Highest value" value={slide.config.max} min={0} max={10} error={errors['config.max']} onChange={(max) => cfg({ max })} />
          <TextField label="Label for lowest" value={slide.config.min_label} maxLength={60} error={errors['config.min_label']} onChange={(min_label) => cfg({ min_label })} />
          <TextField label="Label for highest" value={slide.config.max_label} maxLength={60} error={errors['config.max_label']} onChange={(max_label) => cfg({ max_label })} />
        </div>
      )}

      {(slide.type === 'word_cloud' || slide.type === 'open_ended' || slide.type === 'qa') && (
        <p className="rounded-xl bg-mist p-3 text-sm text-ink/65">
          Response limits for this slide are in the settings panel.
        </p>
      )}
    </div>
  )
}
