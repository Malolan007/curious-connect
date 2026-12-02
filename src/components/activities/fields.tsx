import { useId, type ReactNode } from 'react'
import { Plus, X } from 'lucide-react'
import { cn } from '@/lib/utils'

export function Field({ label, hint, error, children, htmlFor }: {
  label: string; hint?: string; error?: string; children: ReactNode; htmlFor?: string
}) {
  return (
    <div>
      <label htmlFor={htmlFor} className="mb-1.5 block text-sm font-semibold">{label}</label>
      {children}
      {hint && !error && <p className="mt-1 text-xs text-ink/55">{hint}</p>}
      {error && <p role="alert" className="mt-1 text-xs font-medium text-stop">{error}</p>}
    </div>
  )
}

interface TextProps { label: string; value: string; onChange: (v: string) => void; error?: string; hint?: string; placeholder?: string; maxLength?: number; multiline?: boolean; large?: boolean }
export function TextField({ label, value, onChange, error, hint, placeholder, maxLength, multiline, large }: TextProps) {
  const id = useId()
  const common = {
    id, value, placeholder, maxLength, 'aria-invalid': !!error,
    className: cn('field', large && 'font-display text-xl font-semibold', error && 'border-stop'),
  }
  return (
    <Field label={label} hint={hint} error={error} htmlFor={id}>
      {multiline
        ? <textarea rows={4} {...common} onChange={(e) => onChange(e.target.value)} />
        : <input type="text" {...common} onChange={(e) => onChange(e.target.value)} />}
    </Field>
  )
}

interface NumProps { label: string; value: number; onChange: (v: number) => void; error?: string; hint?: string; min?: number; max?: number }
export function NumberField({ label, value, onChange, error, hint, min, max }: NumProps) {
  const id = useId()
  return (
    <Field label={label} hint={hint} error={error} htmlFor={id}>
      <input
        id={id} type="number" inputMode="numeric" min={min} max={max} aria-invalid={!!error}
        value={Number.isNaN(value) ? '' : value}
        onChange={(e) => onChange(e.target.value === '' ? Number.NaN : Number(e.target.value))}
        className={cn('field', error && 'border-stop')}
      />
    </Field>
  )
}

export function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  const id = useId()
  return (
    <div className="flex items-start justify-between gap-4">
      <label htmlFor={id} className="text-sm">
        <span className="font-semibold">{label}</span>
        {hint && <span className="mt-0.5 block text-xs text-ink/55">{hint}</span>}
      </label>
      <button
        id={id} type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)}
        className={cn('relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition-colors', checked ? 'bg-signal' : 'bg-line')}
      >
        <span className={cn('absolute top-0.5 size-5 rounded-full bg-white shadow transition-all', checked ? 'left-[22px]' : 'left-0.5')} />
      </button>
    </div>
  )
}

interface ListProps {
  label: string
  values: string[]
  onChange: (v: string[]) => void
  min: number
  max: number
  errors: Record<string, string>
  path: string                       // e.g. "config.options"
  addLabel: string
  placeholder: (i: number) => string
  /** Quiz: radio buttons to mark the correct entry. */
  correct?: { index: number | null; onChange: (i: number) => void; error?: string }
}
export function ListField({ label, values, onChange, min, max, errors, path, addLabel, placeholder, correct }: ListProps) {
  const groupId = useId()
  const set = (i: number, v: string) => onChange(values.map((x, j) => (j === i ? v : x)))
  const remove = (i: number) => {
    onChange(values.filter((_, j) => j !== i))
    if (correct && correct.index !== null) {
      if (i === correct.index) correct.onChange(-1)
      else if (i < correct.index) correct.onChange(correct.index - 1)
    }
  }
  const listError = errors[path]
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-semibold">{label}</legend>
      <ul className="space-y-2">
        {values.map((v, i) => {
          const err = errors[`${path}.${i}`]
          return (
            <li key={i}>
              <div className="flex items-center gap-2">
                {correct && (
                  <input
                    type="radio" name={`${groupId}-correct`} checked={correct.index === i} onChange={() => correct.onChange(i)}
                    aria-label={`Mark option ${i + 1} as the correct answer`} className="size-5 shrink-0 accent-[var(--color-go)]"
                  />
                )}
                <input
                  type="text" value={v} maxLength={120} placeholder={placeholder(i)} aria-label={`${label} ${i + 1}`}
                  aria-invalid={!!err} onChange={(e) => set(i, e.target.value)} className={cn('field', err && 'border-stop')}
                />
                <button type="button" onClick={() => remove(i)} disabled={values.length <= min}
                  aria-label={`Remove ${label.toLowerCase()} ${i + 1}`}
                  className="rounded-lg p-2 text-ink/50 hover:bg-mist hover:text-stop disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-ink/50">
                  <X className="size-4" aria-hidden />
                </button>
              </div>
              {err && <p role="alert" className="mt-1 text-xs font-medium text-stop">{err}</p>}
            </li>
          )
        })}
      </ul>
      {listError && <p role="alert" className="mt-1 text-xs font-medium text-stop">{listError}</p>}
      {correct?.error && <p role="alert" className="mt-1 text-xs font-medium text-stop">{correct.error}</p>}
      <button type="button" onClick={() => onChange([...values, ''])} disabled={values.length >= max} className="btn-quiet mt-3">
        <Plus className="size-4" aria-hidden /> {addLabel}
      </button>
    </fieldset>
  )
}
