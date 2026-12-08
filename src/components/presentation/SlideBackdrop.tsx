import { useState } from 'react'
import shineonUrl from '@/assets/backgrounds/shineon.jpg'
import { DEFAULT_BACKGROUND, defaultDim, type SlideConfigMap } from '@/lib/slideConfig'
import { backgroundUrl } from '@/services/backgroundService'

type Design = SlideConfigMap['heading']['design']

/** The address of the built-in Shine On picture (bundled with the app, so it works offline and under any base path). */
export const SHINEON_URL = shineonUrl

function BackdropImage({ src, dim }: { src: string; dim: number }) {
  const [failed, setFailed] = useState(false)
  if (failed) return null          // the colour behind it shows instead
  return (
    <>
      <img src={src} alt="" draggable={false} decoding="async" onError={() => setFailed(true)}
        className="pointer-events-none absolute inset-0 -z-10 size-full select-none object-cover" />
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 bg-black" style={{ opacity: dim / 100 }} />
    </>
  )
}

/**
 * The picture behind a slide (the built-in Shine On picture or an uploaded one), with a darkening layer so text stays
 * readable. Solid colours draw nothing here. Place it first inside a container that has `isolate` and a position.
 */
export function SlideBackdrop({ design }: { design: Design }) {
  const background = design?.background ?? DEFAULT_BACKGROUND
  const dim = design?.dim ?? defaultDim(background)
  if (background === 'shineon') return <BackdropImage key="shineon" src={SHINEON_URL} dim={dim} />
  if (background === 'image' && design?.image_path) return <BackdropImage key={design.image_path} src={backgroundUrl(design.image_path)} dim={dim} />
  return null
}
