import { useState } from 'react'
import { DEFAULT_BACKGROUND_DIM, type SlideConfigMap } from '@/lib/slideConfig'
import { backgroundUrl } from '@/services/backgroundService'

type Design = SlideConfigMap['heading']['design']

function BackdropImage({ path, dim }: { path: string; dim: number }) {
  const [failed, setFailed] = useState(false)
  if (failed) return null          // the colour behind it shows instead
  return (
    <>
      <img src={backgroundUrl(path)} alt="" draggable={false} loading="lazy" decoding="async" onError={() => setFailed(true)}
        className="pointer-events-none absolute inset-0 -z-10 size-full select-none object-cover" />
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 bg-black" style={{ opacity: dim / 100 }} />
    </>
  )
}

/**
 * The uploaded picture behind a slide, with a darkening layer so text stays readable.
 * Place it first inside a container that has `isolate relative/absolute`: it sits behind the content but above the colour.
 */
export function SlideBackdrop({ design }: { design: Design }) {
  if (!design || design.background !== 'image' || !design.image_path) return null
  return <BackdropImage key={design.image_path} path={design.image_path} dim={design.dim ?? DEFAULT_BACKGROUND_DIM} />
}
