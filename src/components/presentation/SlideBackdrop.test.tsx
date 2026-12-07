import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/services/backgroundService', () => ({ backgroundUrl: (p: string) => `https://files.example/${p}` }))
import { newDraftSlide, type Slide } from '@/lib/slideConfig'
import { LiveSlide } from './LiveSlide'
import { SlideBackdrop } from './SlideBackdrop'
import { SlideCanvas } from './SlideCanvas'
import { THEMES } from './slideTheme'

const PATH = '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d/3f2a9c1e-5b7d-4e86-9a10-c2d4e6f80a12.jpg'
const withDesign = (type: Slide['type'], design: unknown) =>
  ({ ...newDraftSlide(type, 'p', 's1', 0), title: 'Hello', config: { ...newDraftSlide(type, 'p', 's1', 0).config, design } }) as Slide

describe('SlideBackdrop', () => {
  it('draws the uploaded picture and a darkening layer of the chosen strength', () => {
    const { container } = render(<SlideBackdrop design={{ background: 'image', image_path: PATH, dim: 60 }} />)
    expect(container.querySelector('img')).toHaveAttribute('src', `https://files.example/${PATH}`)
    expect((container.querySelector('div[aria-hidden]') as HTMLElement).style.opacity).toBe('0.6')
  })

  it('uses a default darkening when none was chosen, and allows none at all', () => {
    const a = render(<SlideBackdrop design={{ background: 'image', image_path: PATH }} />)
    expect((a.container.querySelector('div[aria-hidden]') as HTMLElement).style.opacity).toBe('0.4')
    const b = render(<SlideBackdrop design={{ background: 'image', image_path: PATH, dim: 0 }} />)
    expect((b.container.querySelector('div[aria-hidden]') as HTMLElement).style.opacity).toBe('0')
  })

  it.each([
    ['no design', undefined],
    ['a colour', { background: 'violet' }],
    ['a colour while a picture is kept for later', { background: 'light', image_path: PATH }],
    ['image chosen but no picture', { background: 'image' }],
  ])('draws nothing for %s', (_n, design) => {
    const { container } = render(<SlideBackdrop design={design as never} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('falls back to the plain colour when the picture cannot be loaded', () => {
    const { container } = render(<SlideBackdrop design={{ background: 'image', image_path: PATH }} />)
    fireEvent.error(container.querySelector('img')!)
    expect(container).toBeEmptyDOMElement()
  })

  it('is hidden from screen readers and never takes clicks', () => {
    const { container } = render(<SlideBackdrop design={{ background: 'image', image_path: PATH }} />)
    expect(container.querySelector('img')).toHaveAttribute('alt', '')
    expect(container.querySelector('img')!.className).toContain('pointer-events-none')
  })
})

describe('slides with a picture background', () => {
  it('a content slide shows the picture behind its text, with light text', () => {
    const { container } = render(<SlideCanvas slide={withDesign('heading', { background: 'image', image_path: PATH })} />)
    expect(container.querySelector('img')).toHaveAttribute('src', `https://files.example/${PATH}`)
    expect(screen.getByRole('heading', { name: 'Hello' })).toBeInTheDocument()
    expect(container.firstElementChild!.className).toContain('text-white')
  })

  it('a colour slide has no picture element', () => {
    const { container } = render(<SlideCanvas slide={withDesign('heading', { background: 'violet', image_path: PATH })} />)
    expect(container.querySelector('img')).toBeNull()
  })

  it('an interactive slide on the big screen shows the picture too', () => {
    const results = { server_now: new Date().toISOString(), status: 'live', phase: 'open', phase_opened_at: null, joined: 1, connected: 1, slide_id: 's1', responses: 0, respondents: 0, type: 'poll', data: { counts: [0, 0] } } as never
    const { container } = render(<LiveSlide slide={withDesign('poll', { background: 'image', image_path: PATH, dim: 30 })} results={results} clockOffsetMs={0} moderating={false} onRemove={() => {}} />)
    expect(container.querySelector('img')).toHaveAttribute('src', `https://files.example/${PATH}`)
  })
})

describe('themes', () => {
  it('the picture theme uses light text and tinted panels', () => {
    expect(THEMES.image.surface).toContain('text-white')
    expect(THEMES.image.row).toContain('bg-black')
  })
})
