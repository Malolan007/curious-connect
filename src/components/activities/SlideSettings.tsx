import type { ReactNode } from 'react'
import type { SlideErrors } from '@/lib/slideConfig'
import type { Background } from '@/types/slides'
import { cn } from '@/lib/utils'
import { NumberField, Toggle } from './fields'
import { patchConfig, type EditorProps } from './SlideEditor'

const BACKGROUNDS: { value: Background; label: string; swatch: string }[] = [
  { value: 'navy', label: 'Navy', swatch: 'bg-ink' },
  { value: 'violet', label: 'Violet', swatch: 'bg-signal' },
  { value: 'light', label: 'Light', swatch: 'bg-white border border-line' },
]

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-4 border-b border-line p-4 last:border-0">
      <h3 className="font-display text-sm font-bold">{title}</h3>
      {children}
    </section>
  )
}

export function SlideSettings({ slide, errors, onChange }: Pick<EditorProps, 'slide' | 'onChange'> & { errors: SlideErrors }) {
  const cfg = (patch: Record<string, unknown>) => patchConfig(onChange, patch)
  const bg = slide.config.design?.background ?? 'navy'
  const hasResponseSettings = ['word_cloud', 'multi_poll', 'quiz', 'open_ended', 'qa'].includes(slide.type)

  return (
    <div>
      {hasResponseSettings && (
        <Section title="Responses">
          {slide.type === 'word_cloud' && (
            <>
              <NumberField label="Words per person" value={slide.config.max_entries} min={1} max={10} error={errors['config.max_entries']} onChange={(max_entries) => cfg({ max_entries })} hint="How many times each person can submit." />
              <NumberField label="Longest word or phrase" value={slide.config.max_length} min={5} max={100} error={errors['config.max_length']} onChange={(max_length) => cfg({ max_length })} hint="Characters." />
            </>
          )}
          {slide.type === 'multi_poll' && (
            <NumberField
              label="Most choices per person" value={slide.config.max_choices ?? Number.NaN} min={1} max={10}
              error={errors['config.max_choices']} hint="Leave empty to allow any number."
              onChange={(v) => cfg({ max_choices: Number.isNaN(v) ? null : v })}
            />
          )}
          {slide.type === 'quiz' && (
            <>
              <NumberField label="Time limit (seconds)" value={slide.config.time_limit} min={5} max={300} error={errors['config.time_limit']} onChange={(time_limit) => cfg({ time_limit })} />
              <NumberField label="Points for a correct answer" value={slide.config.points} min={0} max={10000} error={errors['config.points']} onChange={(points) => cfg({ points })} />
              <Toggle label="Speed bonus" hint="Faster correct answers earn up to the full points; slower ones earn at least half." checked={slide.config.speed_bonus} onChange={(speed_bonus) => cfg({ speed_bonus })} />
            </>
          )}
          {slide.type === 'open_ended' && (
            <>
              <NumberField label="Answers per person" value={slide.config.max_entries} min={1} max={20} error={errors['config.max_entries']} onChange={(max_entries) => cfg({ max_entries })} />
              <NumberField label="Longest answer" value={slide.config.max_length} min={10} max={1000} error={errors['config.max_length']} onChange={(max_length) => cfg({ max_length })} hint="Characters." />
              <Toggle label="Show names" hint="Display the name people entered next to their answer." checked={slide.config.show_names} onChange={(show_names) => cfg({ show_names })} />
            </>
          )}
          {slide.type === 'qa' && (
            <>
              <NumberField label="Longest question" value={slide.config.max_length} min={20} max={500} error={errors['config.max_length']} onChange={(max_length) => cfg({ max_length })} hint="Characters." />
              <Toggle label="Allow anonymous questions" checked={slide.config.allow_anonymous} onChange={(allow_anonymous) => cfg({ allow_anonymous })} />
            </>
          )}
        </Section>
      )}

      <Section title="Design">
        <fieldset>
          <legend className="mb-2 text-sm font-semibold">Background</legend>
          <div className="flex gap-2">
            {BACKGROUNDS.map((b) => (
              <label key={b.value} className={cn('flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-lilac', bg === b.value ? 'border-signal bg-signal-soft' : 'border-line bg-paper')}>
                <input type="radio" name="slide-bg" value={b.value} checked={bg === b.value} onChange={() => cfg({ design: { background: b.value } })} className="sr-only" />
                <span className={cn('size-4 rounded-full', b.swatch)} aria-hidden />{b.label}
              </label>
            ))}
          </div>
        </fieldset>
      </Section>

      {slide.type === 'quiz' && slide.answer === null && (
        <p role="status" className="m-4 rounded-xl border border-warn/40 bg-warn/10 p-3 text-xs text-ink/80">
          Choose the correct answer before launching. The event cannot start while a quiz has no answer.
        </p>
      )}
    </div>
  )
}
