import type { Slide } from '@/lib/slideConfig'
import type { ParticipantState, PublicSlide } from '@/types/participant'
import { ActivityScreen } from './ActivityScreen'
import { PREVIEW_TOKEN } from './shared'

/**
 * What a phone shows for this slide, built from the real participant screens. The content is `inert`
 * (nothing can be tapped), the submit path refuses to send when given the preview token, and the quiz timer is off because no phase has been opened.
 */
export function PhonePreview({ slide }: { slide: Slide }) {
  const publicSlide = { id: slide.id, type: slide.type, title: slide.title, config: slide.config } as PublicSlide
  const state: ParticipantState = {
    server_now: new Date().toISOString(),
    event: { id: 'preview', status: 'live', phase: 'open', phase_opened_at: null, title: 'Preview' },
    me: { id: 'preview', name: null },
    slide: publicSlide,
    mine: { count: 0, payloads: [] },
    questions: [],
  }
  return (
    <div className="mx-auto w-[min(22rem,100%)] rounded-[2.5rem] border-[10px] border-ink bg-ink shadow-xl" role="img" aria-label={`Phone preview of slide: ${slide.title || 'Untitled'}`}>
      <div inert className="h-[36rem] overflow-y-auto rounded-[1.8rem] bg-ink p-5 text-white">
        <ActivityScreen state={state} token={PREVIEW_TOKEN} clockOffsetMs={0} refresh={async () => {}} />
      </div>
    </div>
  )
}
