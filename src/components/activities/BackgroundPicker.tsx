import { useId, useRef, useState, type ReactNode } from 'react'
import { ImagePlus, Loader2, Trash2 } from 'lucide-react'
import shineonThumb from '@/assets/backgrounds/shineon-thumb.jpg'
import { ALLOWED_IMAGE_TYPES, prepareBackground } from '@/lib/imageFile'
import { DEFAULT_BACKGROUND, DEFAULT_BACKGROUND_DIM, defaultDim, type SlideConfigMap } from '@/lib/slideConfig'
import { cn, errorMessage } from '@/lib/utils'
import { backgroundUrl, uploadBackground } from '@/services/backgroundService'
import type { Background } from '@/types/slides'

export type Design = SlideConfigMap['heading']['design']

const COLOURS: { value: 'navy' | 'violet' | 'light'; label: string; swatch: string }[] = [
  { value: 'navy', label: 'Navy', swatch: 'bg-ink' },
  { value: 'violet', label: 'Violet', swatch: 'bg-signal' },
  { value: 'light', label: 'Light', swatch: 'bg-white border border-line' },
]

const choiceClass = (on: boolean) => cn(
  'flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-lilac',
  on ? 'border-signal bg-signal-soft' : 'border-line bg-paper',
)

function GroupLabel({ children }: { children: ReactNode }) {
  return <p className="mb-1.5 mt-3 text-xs font-semibold uppercase tracking-wide text-ink/50 first:mt-0">{children}</p>
}

interface Props {
  design: Design
  /** Receives a function that turns the slide's current design into the new one, so a slow upload cannot overwrite later edits. */
  onChange: (update: (current: Design) => Design) => void
}

/**
 * Background choices for one slide: the built-in Shine On picture (the default), three solid colours, or a picture the
 * presenter uploads. An uploaded picture is kept when another background is chosen, so it can be picked again.
 */
export function BackgroundPicker({ design, onChange }: Props) {
  const bg: Background = design?.background ?? DEFAULT_BACKGROUND
  const path = design?.image_path
  const dim = design?.dim ?? defaultDim(bg)
  const isPicture = bg === 'shineon' || bg === 'image'
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const dimId = useId()
  const groupName = useId()

  // Each picture has its own sensible darkening, so a dim chosen for one is not carried to the other.
  const setBackground = (background: Background) => onChange((d) => {
    const { dim: _old, ...rest } = d ?? { background }
    return { ...rest, background }
  })

  async function upload(file: File) {
    setError(null); setBusy(true)
    try {
      const ready = await prepareBackground(file)
      const imagePath = await uploadBackground(ready)
      onChange((d) => ({ ...d, background: 'image', image_path: imagePath, dim: d?.background === 'image' && d.dim !== undefined ? d.dim : DEFAULT_BACKGROUND_DIM }))
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  // The file stays in storage: another slide, or a copy of this presentation, may still use the same picture.
  const remove = () => onChange((d) => (d?.background === 'image' || !d ? { background: DEFAULT_BACKGROUND } : { background: d.background }))

  const radio = (value: Background) => (
    <input type="radio" name={groupName} value={value} checked={bg === value} onChange={() => setBackground(value)} className="sr-only" />
  )

  return (
    <div>
      <fieldset>
        <legend className="mb-2 text-sm font-semibold">Background</legend>

        <GroupLabel>Picture</GroupLabel>
        <div className="flex flex-wrap gap-2">
          <label className={choiceClass(bg === 'shineon')}>
            {radio('shineon')}
            <img src={shineonThumb} alt="" className="h-5 w-9 rounded object-cover" />Shine On
            <span className="text-xs text-ink/50">(default)</span>
          </label>
          {path && (
            <label className={choiceClass(bg === 'image')}>
              {radio('image')}
              <img src={backgroundUrl(path)} alt="" className="h-5 w-9 rounded object-cover" />Your image
            </label>
          )}
        </div>

        <GroupLabel>Solid colour</GroupLabel>
        <div className="flex flex-wrap gap-2">
          {COLOURS.map((c) => (
            <label key={c.value} className={choiceClass(bg === c.value)}>
              {radio(c.value)}
              <span className={cn('size-4 rounded-full', c.swatch)} aria-hidden />{c.label}
            </label>
          ))}
        </div>
      </fieldset>

      <GroupLabel>Upload your own</GroupLabel>
      {path ? (
        <div className="space-y-2">
          <img src={backgroundUrl(path)} alt="Your uploaded background picture" className="aspect-video w-full rounded-lg border border-line object-cover" />
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-quiet" disabled={busy} onClick={() => fileInput.current?.click()}>
              {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <ImagePlus className="size-4" aria-hidden />} Replace image
            </button>
            <button type="button" className="btn-quiet hover:!text-stop" disabled={busy} onClick={remove}>
              <Trash2 className="size-4" aria-hidden /> Remove image
            </button>
          </div>
        </div>
      ) : (
        <div>
          <button type="button" disabled={busy} onClick={() => fileInput.current?.click()}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-line bg-paper px-3 py-4 text-sm font-semibold text-ink/70 hover:border-signal hover:text-signal disabled:opacity-60">
            {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <ImagePlus className="size-4" aria-hidden />} Upload an image
          </button>
          <p className="mt-1 text-xs text-ink/55">JPG, PNG or WebP. Wide pictures (16:9, such as 1920 by 1080) fit best. Large pictures are shrunk for you.</p>
        </div>
      )}

      {isPicture && (
        <div className="mt-4">
          <label htmlFor={dimId} className="mb-1 flex items-center justify-between text-sm font-semibold">
            Darken the picture <span className="font-normal tabular-nums text-ink/60">{dim}%</span>
          </label>
          <input
            id={dimId} type="range" min={0} max={80} step={5} value={dim} aria-valuetext={`${dim} percent`}
            onChange={(e) => onChange((d) => ({ ...d, background: d?.background ?? DEFAULT_BACKGROUND, dim: Number(e.target.value) }))}
            className="w-full accent-[var(--color-signal)]"
          />
          <p className="mt-1 text-xs text-ink/55">Darker makes the white text easier to read on a busy picture.</p>
        </div>
      )}

      <input
        ref={fileInput} type="file" hidden accept={ALLOWED_IMAGE_TYPES.join(',')} data-testid="background-file"
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void upload(f) }}
      />
      {busy && <p role="status" className="mt-2 text-xs text-ink/60">Uploading…</p>}
      {error && <p role="alert" className="mt-2 text-xs font-medium text-stop">{error}</p>}
    </div>
  )
}
