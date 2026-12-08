import { describe, expect, it } from 'vitest'
import { convertSlide, defaultConfigs, isSaveable, newDraftSlide, validateSlide, type Slide } from './slideConfig'
import { SLIDE_META } from './slideMeta'
import type { SlideType } from '@/types/slides'
import backgroundCases from '../../supabase/tests/background-cases.json'

const types = Object.keys(SLIDE_META) as SlideType[]
const make = (type: SlideType, patch: Record<string, unknown> = {}, extra: Partial<Slide> = {}) => {
  const s = newDraftSlide(type, 'p1', 's1', 0)
  return { ...s, ...extra, config: { ...s.config, ...patch } } as Slide
}

describe('defaults', () => {
  it.each(types)('%s: a fresh slide is valid (quiz only lacks its answer)', (type) => {
    const errors = validateSlide(newDraftSlide(type, 'p', 's', 0))
    if (type === 'quiz') expect(Object.keys(errors)).toEqual(['answer'])
    else expect(errors).toEqual({})
  })
})

describe('validation', () => {
  it('requires a question for interactive slides but not for text/image', () => {
    expect(validateSlide(make('poll', {}, { title: '  ' })).title).toBeTruthy()
    expect(validateSlide(make('text', {}, { title: '' }))).toEqual({})
    expect(validateSlide(make('image', {}, { title: '' }))).toEqual({})
  })
  it('polls need 2 to 10 non-empty options and point at the bad one', () => {
    expect(validateSlide(make('poll', { options: ['only'] }))['config.options']).toMatch(/at least 2/i)
    const e = validateSlide(make('poll', { options: ['a', ' ', 'c'] }))
    expect(e['config.options.1']).toBeTruthy()
    expect(validateSlide(make('poll', { options: Array.from({ length: 11 }, (_, i) => `o${i}`) }))['config.options']).toBeTruthy()
  })
  it('multi_poll max_choices cannot exceed option count', () => {
    expect(validateSlide(make('multi_poll', { options: ['a', 'b'], max_choices: 3 }))['config.max_choices']).toBeTruthy()
    expect(validateSlide(make('multi_poll', { options: ['a', 'b'], max_choices: null }))).toEqual({})
  })
  it('quiz needs a correct answer within the options and sane limits', () => {
    expect(validateSlide(make('quiz', {}, { answer: null })).answer).toBeTruthy()
    expect(validateSlide(make('quiz', {}, { answer: 9 })).answer).toBeTruthy()
    expect(validateSlide(make('quiz', {}, { answer: 2 }))).toEqual({})
    expect(validateSlide(make('quiz', { time_limit: 4 }, { answer: 0 }))['config.time_limit']).toBeTruthy()
    expect(validateSlide(make('quiz', { points: -1 }, { answer: 0 }))['config.points']).toBeTruthy()
    expect(validateSlide(make('quiz', { time_limit: Number.NaN }, { answer: 0 }))['config.time_limit']).toBeTruthy()
  })
  it('scale needs max above min', () => {
    expect(validateSlide(make('scale', { min: 5, max: 5 }))['config.max']).toBeTruthy()
    expect(validateSlide(make('scale', { min: 0, max: 10 }))).toEqual({})
    expect(validateSlide(make('scale', { min: 1, max: 11 }))['config.max']).toBeTruthy()
  })
  it('image addresses must be https', () => {
    expect(validateSlide(make('image', { url: 'http://x.test/a.png' }))['config.url']).toBeTruthy()
    expect(validateSlide(make('image', { url: 'https://x.test/a.png' }))).toEqual({})
    expect(validateSlide(make('poll', { image_url: 'javascript:alert(1)' }))['config.image_url']).toBeTruthy()
  })
  it('word cloud and open-ended limits', () => {
    expect(validateSlide(make('word_cloud', { max_entries: 0 }))['config.max_entries']).toBeTruthy()
    expect(validateSlide(make('open_ended', { max_length: 5 }))['config.max_length']).toBeTruthy()
    expect(validateSlide(make('qa', { max_length: 600 }))['config.max_length']).toBeTruthy()
  })
  it('a quiz missing only its answer can still be saved', () => {
    const s = make('quiz', {}, { answer: null })
    expect(isSaveable(s, validateSlide(s))).toBe(true)
    const bad = make('quiz', { points: -5 }, { answer: null })
    expect(isSaveable(bad, validateSlide(bad))).toBe(false)
  })
})

describe('convertSlide', () => {
  it('carries list entries, description and design between compatible types', () => {
    const poll = make('poll', { options: ['Red', 'Blue', 'Green'], description: 'Pick', design: { background: 'light' } }, { title: 'Favourite colour?' })
    const ranking = convertSlide(poll, 'ranking')
    expect(ranking.type).toBe('ranking')
    expect((ranking.config as { items: string[] }).items).toEqual(['Red', 'Blue', 'Green'])
    expect(ranking.config.design?.background).toBe('light')
    expect(ranking.title).toBe('Favourite colour?')
    const quiz = convertSlide(poll, 'quiz')
    expect((quiz.config as { options: string[] }).options).toEqual(['Red', 'Blue', 'Green'])
    expect(quiz.answer).toBeNull()
  })
  it('replaces an untouched default title with the new type default', () => {
    const wc = newDraftSlide('word_cloud', 'p', 's', 0)
    expect(convertSlide(wc, 'scale').title).toBe(newDraftSlide('scale', 'p', 's', 0).title)
  })
  it('produces valid configs for every type pair', () => {
    for (const from of types) for (const to of types) {
      const out = convertSlide(newDraftSlide(from, 'p', 's', 0), to)
      const keys = Object.keys(validateSlide(out))
      expect(keys.filter((k) => !(to === 'quiz' && k === 'answer')), `${from} -> ${to}`).toEqual([])
    }
  })
  it('default config factories return fresh objects', () => {
    expect(defaultConfigs.poll()).not.toBe(defaultConfigs.poll())
  })
})

describe('slide backgrounds (shared case list, also checked against the database)', () => {
  it.each(backgroundCases.map((c) => [c.name, c] as const))('%s', (_name, c) => {
    const slide = { ...newDraftSlide('heading', 'p', 's', 0), config: { subtitle: '', design: c.design } } as unknown as Slide
    const errors = validateSlide(slide)
    expect(Object.keys(errors).length === 0).toBe(c.valid)
  })

  it('asks for a picture or a colour when image is chosen with nothing uploaded', () => {
    const slide = { ...newDraftSlide('heading', 'p', 's', 0), config: { subtitle: '', design: { background: 'image' } } } as unknown as Slide
    expect(validateSlide(slide)['config.design.image_path']).toMatch(/Upload an image/)
  })

  it('keeps the picture when a slide changes type', () => {
    const design = { background: 'image', image_path: '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d/3f2a9c1e-5b7d-4e86-9a10-c2d4e6f80a12.jpg', dim: 30 }
    const poll = { ...newDraftSlide('poll', 'p', 's', 0), config: { ...newDraftSlide('poll', 'p', 's', 0).config, design } } as unknown as Slide
    expect((convertSlide(poll, 'quiz').config as { design: unknown }).design).toEqual(design)
  })
})

describe('default background', () => {
  it.each(types)('%s: a new slide starts on Shine On', (type) => {
    expect((newDraftSlide(type, 'p', 's', 0).config as { design?: { background: string } }).design).toEqual({ background: 'shineon' })
  })
})
