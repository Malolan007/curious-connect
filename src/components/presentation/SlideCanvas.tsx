import { useState } from 'react'
import { ImageOff } from 'lucide-react'
import type { SlideConfigMap, Slide } from '@/lib/slideConfig'
import { cn } from '@/lib/utils'
import { SlideBackdrop } from './SlideBackdrop'
import { THEMES } from './slideTheme'

function SlideImage({ url, className }: { url: string; className?: string }) {
  const [failed, setFailed] = useState(false)
  if (!url.trim()) return null
  if (failed) {
    return <div className={cn('grid place-items-center rounded-[1.5cqw] bg-black/10 text-[1.8cqw]', className)}><ImageOff className="size-[4cqw]" aria-label="Image could not be loaded" /></div>
  }
  return <img src={url} alt="" onError={() => setFailed(true)} className={cn('rounded-[1.5cqw] object-contain', className)} />
}

/** Renders one slide at 16:9. Results are not passed in yet; live results arrive in Phase 4. */
export function SlideCanvas({ slide, responseCount }: { slide: Slide; responseCount?: number }) {
  const live = responseCount !== undefined
  const n = responseCount ?? 0
  const theme = THEMES[slide.config.design?.background ?? 'navy']
  const title = slide.title.trim()
  const Title = ({ size = 'text-[4.2cqw]' }: { size?: string }) =>
    <h2 className={cn('font-display font-bold leading-[1.1]', size)}>{title || 'Untitled'}</h2>
  const Footer = ({ text }: { text: string }) => <p className={cn('mt-auto pt-[2cqw] text-[1.6cqw]', theme.muted)}>{text}</p>

  let body: React.ReactNode
  switch (slide.type) {
    case 'heading':
      body = (
        <div className="m-auto max-w-[80%] text-center">
          <Title size="text-[7cqw]" />
          {slide.config.subtitle && <p className={cn('mt-[2cqw] text-[2.8cqw]', theme.muted)}>{slide.config.subtitle}</p>}
        </div>)
      break
    case 'text':
      body = (
        <div className="my-auto max-w-[85%]">
          {title && <Title />}
          <p className="mt-[2cqw] whitespace-pre-line text-[2.6cqw] leading-snug">{slide.config.body || 'Your text appears here.'}</p>
        </div>)
      break
    case 'image':
      body = (
        <div className="flex h-full min-h-0 flex-col items-center gap-[1.5cqw]">
          {title && <Title size="text-[3.4cqw]" />}
          {slide.config.url.trim() ? <SlideImage url={slide.config.url.trim()} className="min-h-0 flex-1" /> : <p className={cn('m-auto text-[2.2cqw]', theme.muted)}>Add an image address to show a picture.</p>}
          {slide.config.caption && <p className={cn('text-[1.8cqw]', theme.muted)}>{slide.config.caption}</p>}
        </div>)
      break
    case 'poll': case 'multi_poll': case 'quiz': {
      const cfg = slide.config as SlideConfigMap['poll']
      body = (
        <div className="flex min-h-0 flex-1 flex-col">
          <Title />
          {cfg.description && <p className={cn('mt-[1cqw] text-[2cqw]', theme.muted)}>{cfg.description}</p>}
          <div className="mt-[2.5cqw] flex min-h-0 flex-1 gap-[3cqw]">
            <ul className="flex min-w-0 flex-1 flex-col justify-center gap-[1.2cqw]">
              {cfg.options.map((o, i) => (
                <li key={i} className={cn('flex items-center gap-[1.5cqw] rounded-[1.2cqw] border px-[1.6cqw] py-[1cqw] text-[2.2cqw]', theme.row)}>
                  <span className={cn('grid size-[3.4cqw] shrink-0 place-items-center rounded-[0.9cqw] text-[1.8cqw] font-bold', theme.badge)}>{String.fromCharCode(65 + i)}</span>
                  <span className="min-w-0 flex-1 truncate">{o || '…'}</span>
                  {!live && <span className={cn('text-[1.8cqw]', theme.muted)}>0%</span>}
                </li>
              ))}
            </ul>
            <SlideImage url={cfg.image_url} className="max-h-full w-[28%] self-center" />
          </div>
          <Footer text={slide.type === 'quiz' ? `Quiz · ${slide.config.time_limit} s · ${slide.config.points} points · ${n} answers` : slide.type === 'multi_poll' ? `${n} responses · select several` : `${n} responses`} />
        </div>)
      break
    }
    case 'word_cloud':
      body = (<div className="flex min-h-0 flex-1 flex-col"><Title /><p className={cn('m-auto text-[2.4cqw]', theme.muted)}>{live ? 'Collecting responses…' : 'Words appear here as people respond.'}</p><Footer text={`${n} responses`} /></div>)
      break
    case 'open_ended': case 'qa':
      body = (<div className="flex min-h-0 flex-1 flex-col"><Title /><p className={cn('m-auto text-[2.4cqw]', theme.muted)}>{live ? 'Collecting responses…' : slide.type === 'qa' ? 'Audience questions appear here, most popular first.' : 'Answers appear here as people respond.'}</p><Footer text={slide.type === 'qa' ? `${n} questions` : `${n} responses`} /></div>)
      break
    case 'scale': {
      const { min, max, min_label, max_label } = slide.config
      const count = Number.isFinite(min) && Number.isFinite(max) && max > min ? Math.min(max - min + 1, 11) : 0
      body = (
        <div className="flex min-h-0 flex-1 flex-col">
          <Title />
          <div className="m-auto w-full">
            <div className="flex justify-between gap-[1cqw]">
              {Array.from({ length: count }, (_, i) => (
                <span key={i} className={cn('grid size-[6cqw] place-items-center rounded-full border text-[2.4cqw] font-bold', theme.row)}>{min + i}</span>
              ))}
            </div>
            <div className={cn('mt-[1.2cqw] flex justify-between text-[1.8cqw]', theme.muted)}><span>{min_label}</span><span>{max_label}</span></div>
          </div>
          <Footer text={`${n} responses`} />
        </div>)
      break
    }
    case 'ranking':
      body = (
        <div className="flex min-h-0 flex-1 flex-col">
          <Title />
          <ol className="mt-[2.5cqw] flex flex-1 flex-col justify-center gap-[1.2cqw]">
            {slide.config.items.map((o, i) => (
              <li key={i} className={cn('flex items-center gap-[1.5cqw] rounded-[1.2cqw] border px-[1.6cqw] py-[1cqw] text-[2.2cqw]', theme.row)}>
                <span className={cn('grid size-[3.4cqw] place-items-center rounded-full text-[1.8cqw] font-bold', theme.badge)}>{i + 1}</span>
                <span className="truncate">{o || '…'}</span>
              </li>
            ))}
          </ol>
          <Footer text={`${n} rankings`} />
        </div>)
      break
  }

  return <div className={cn('absolute inset-0 isolate flex flex-col p-[4.5cqw]', theme.surface)}><SlideBackdrop design={slide.config.design} />{body}</div>
}
