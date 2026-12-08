// Single source of truth for slide configuration shapes, defaults and validation.
// The database re-checks the same rules (validate_slide_config), so keep both in step.
import { z } from 'zod'
import type { Background, SlideType } from '@/types/slides'

const optionText = z.string().trim().min(1, 'Required').max(120, 'Keep it under 120 characters')
const list = (min: number, max: number) =>
  z.array(optionText).min(min, `Add at least ${min}`).max(max, `At most ${max}`)
const httpsUrl = z.string().max(1000).refine((v) => v.trim() === '' || /^https:\/\/\S+$/.test(v.trim()), 'Must start with https://')
const int = (min: number, max: number, label: string) =>
  z.number({ error: `${label} must be a number` }).int(`${label} must be a whole number`)
    .min(min, `${label}: ${min} or more`).max(max, `${label}: ${max} or less`)

/**
 * Where an uploaded slide background lives in storage: `<owner id>/<random id>.<jpg|png|webp>`.
 * Only this exact shape is accepted, so a slide can never point at an outside address or climb out of the folder.
 * The database checks the same pattern (validate_slide_config); change both together.
 */
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
/** The background every new slide starts with, and the one used when a slide has none recorded. */
export const DEFAULT_BACKGROUND: Background = 'shineon'
/** How much a picture background is darkened when the presenter has not chosen (percent). */
export const DEFAULT_BACKGROUND_DIM = 40
/** The built-in picture is already dark, so it needs only a little. */
export const DEFAULT_SHINEON_DIM = 15
export const defaultDim = (background: Background | undefined) => ((background ?? DEFAULT_BACKGROUND) === 'shineon' ? DEFAULT_SHINEON_DIM : DEFAULT_BACKGROUND_DIM)
export const BACKGROUND_PATH_PATTERN = new RegExp(`^${UUID}/${UUID}\\.(jpg|png|webp)$`)

const design = z.object({
  background: z.enum(['shineon', 'navy', 'violet', 'light', 'image']),
  image_path: z.string().regex(BACKGROUND_PATH_PATTERN, 'Upload the image again').optional(),
  dim: int(0, 80, 'Darkening').optional(),
}).superRefine((v, ctx) => {
  if (v.background === 'image' && !v.image_path) {
    ctx.addIssue({ code: 'custom', path: ['image_path'], message: 'Upload an image, or choose a colour' })
  }
}).optional()

export const configSchemas = {
  heading: z.object({ subtitle: z.string().max(300), design }),
  text: z.object({ body: z.string().max(5000), design }),
  image: z.object({ url: httpsUrl, caption: z.string().max(300), design }),
  word_cloud: z.object({ max_entries: int(1, 10, 'Words per person'), max_length: int(5, 100, 'Word length'), design }),
  poll: z.object({ options: list(2, 10), description: z.string().max(500), image_url: httpsUrl, design }),
  multi_poll: z.object({
    options: list(2, 10), description: z.string().max(500), image_url: httpsUrl,
    max_choices: z.number().int().min(1, 'At least 1').nullable(), design,
  }).superRefine((v, ctx) => {
    if (v.max_choices !== null && v.max_choices > v.options.length) {
      ctx.addIssue({ code: 'custom', path: ['max_choices'], message: 'Cannot exceed the number of options' })
    }
  }),
  quiz: z.object({
    options: list(2, 10), description: z.string().max(500), image_url: httpsUrl,
    time_limit: int(5, 300, 'Time limit'), points: int(0, 10000, 'Points'), speed_bonus: z.boolean(), design,
  }),
  open_ended: z.object({
    max_length: int(10, 1000, 'Answer length'), max_entries: int(1, 20, 'Answers per person'), show_names: z.boolean(), design,
  }),
  qa: z.object({ max_length: int(20, 500, 'Question length'), allow_anonymous: z.boolean(), design }),
  scale: z.object({
    min: int(0, 10, 'Minimum'), max: int(0, 10, 'Maximum'),
    min_label: z.string().max(60), max_label: z.string().max(60), design,
  }).superRefine((v, ctx) => {
    if (v.max <= v.min) ctx.addIssue({ code: 'custom', path: ['max'], message: 'Must be higher than the minimum' })
  }),
  ranking: z.object({ items: list(2, 10), design }),
} as const

export type SlideConfigMap = { [K in SlideType]: z.infer<(typeof configSchemas)[K]> }

interface SlideBase<K extends SlideType> {
  id: string
  presentation_id: string
  position: number
  type: K
  title: string
  config: SlideConfigMap[K]
  /** Quiz only: index of the correct option. Stored in slide_secrets, never sent to participants. */
  answer: number | null
}
export type Slide = { [K in SlideType]: SlideBase<K> }[SlideType]

// ---------- defaults ----------
const base = { design: { background: DEFAULT_BACKGROUND } }
export const defaultConfigs: { [K in SlideType]: () => SlideConfigMap[K] } = {
  heading: () => ({ subtitle: '', ...base }),
  text: () => ({ body: '', ...base }),
  image: () => ({ url: '', caption: '', ...base }),
  word_cloud: () => ({ max_entries: 3, max_length: 30, ...base }),
  poll: () => ({ options: ['Option 1', 'Option 2'], description: '', image_url: '', ...base }),
  multi_poll: () => ({ options: ['Option 1', 'Option 2', 'Option 3'], description: '', image_url: '', max_choices: null, ...base }),
  quiz: () => ({ options: ['Answer 1', 'Answer 2', 'Answer 3', 'Answer 4'], description: '', image_url: '', time_limit: 20, points: 1000, speed_bonus: true, ...base }),
  open_ended: () => ({ max_length: 280, max_entries: 1, show_names: true, ...base }),
  qa: () => ({ max_length: 200, allow_anonymous: true, ...base }),
  scale: () => ({ min: 1, max: 5, min_label: 'Strongly disagree', max_label: 'Strongly agree', ...base }),
  ranking: () => ({ items: ['Item 1', 'Item 2', 'Item 3'], ...base }),
}

export const defaultTitles: Record<SlideType, string> = {
  heading: 'Welcome', text: '', image: '',
  word_cloud: 'What is the first word that comes to mind?',
  poll: 'What would you like to ask?', multi_poll: 'Select all that apply',
  quiz: 'Ask a quiz question', open_ended: 'What do you think?',
  qa: 'Ask us anything', scale: 'How much do you agree?', ranking: 'Rank these in order of priority',
}

export function newDraftSlide(type: SlideType, presentationId: string, id: string, position: number): Slide {
  return { id, presentation_id: presentationId, position, type, title: defaultTitles[type], config: defaultConfigs[type](), answer: null } as Slide
}

/** Switch a slide's type, carrying over its title, list entries and design where they make sense. */
export function convertSlide(slide: Slide, type: SlideType): Slide {
  if (slide.type === type) return slide
  const next = newDraftSlide(type, slide.presentation_id, slide.id, slide.position)
  const old = slide.config as unknown as Record<string, unknown>
  const entries = (old.options ?? old.items) as string[] | undefined
  const target = next.config as unknown as Record<string, unknown>
  if (entries && ('options' in target || 'items' in target)) {
    target['options' in target ? 'options' : 'items'] = entries.slice(0, 10)
  }
  if (old.description !== undefined && 'description' in target) target.description = old.description
  if (old.image_url !== undefined && 'image_url' in target) target.image_url = old.image_url
  if (old.design) target.design = old.design
  const keepTitle = slide.title.trim() !== '' && slide.title !== defaultTitles[slide.type]
  return { ...next, title: keepTitle ? slide.title : defaultTitles[type] } as Slide
}

// ---------- validation ----------
const titleRequired = z.string().trim().min(1, 'Add a title or question').max(300, 'Keep it under 300 characters')
const titleOptional = z.string().max(300, 'Keep it under 300 characters')

export type SlideErrors = Record<string, string>

export function validateSlide(slide: Slide): SlideErrors {
  const schema = z.object({
    title: slide.type === 'text' || slide.type === 'image' ? titleOptional : titleRequired,
    config: configSchemas[slide.type],
    answer: z.number().nullable(),
  }).superRefine((v, ctx) => {
    if (slide.type !== 'quiz') return
    const opts = (slide.config as SlideConfigMap['quiz']).options.length
    if (v.answer === null || v.answer < 0 || v.answer >= opts) {
      ctx.addIssue({ code: 'custom', path: ['answer'], message: 'Choose the correct answer' })
    }
  })
  const result = schema.safeParse({ title: slide.title, config: slide.config, answer: slide.answer })
  if (result.success) return {}
  const errors: SlideErrors = {}
  for (const issue of result.error.issues) {
    const key = issue.path.join('.')
    if (!(key in errors)) errors[key] = issue.message
  }
  return errors
}

/** Quiz answers that are not set yet should not block saving the rest of the slide. */
export function isSaveable(slide: Slide, errors: SlideErrors): boolean {
  const keys = Object.keys(errors)
  return keys.length === 0 || (slide.type === 'quiz' && keys.every((k) => k === 'answer'))
}
