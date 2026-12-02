import { supabase } from '@/lib/supabase'
import { defaultConfigs, defaultTitles, type Slide } from '@/lib/slideConfig'
import type { SlideType } from '@/types/slides'

function fail(error: { message: string } | null): asserts error is null {
  if (error) throw new Error(error.message)
}

export async function listSlides(presentationId: string): Promise<Slide[]> {
  const { data, error } = await supabase
    .from('slides')
    .select('id, presentation_id, position, type, title, config, slide_secrets(answer)')
    .eq('presentation_id', presentationId)
    .order('position', { ascending: true })
  fail(error)
  return (data ?? []).map((row: any) => {
    const secret = Array.isArray(row.slide_secrets) ? row.slide_secrets[0] : row.slide_secrets
    const correct = secret?.answer?.correct
    return {
      id: row.id, presentation_id: row.presentation_id, position: row.position,
      type: row.type, title: row.title, config: row.config,
      answer: typeof correct === 'number' ? correct : null,
    } as Slide
  })
}

export async function addSlide(presentationId: string, type: SlideType, position?: number): Promise<string> {
  const { data, error } = await supabase.rpc('add_slide', {
    p_presentation_id: presentationId, p_type: type, p_title: defaultTitles[type],
    p_config: defaultConfigs[type](), p_position: position ?? null,
  })
  fail(error)
  return data as string
}

export async function saveSlide(slide: Slide): Promise<void> {
  const { error } = await supabase.rpc('save_slide', {
    p_slide_id: slide.id, p_type: slide.type, p_title: slide.title, p_config: slide.config,
    p_answer: slide.type === 'quiz' && slide.answer !== null ? { correct: slide.answer } : null,
  })
  fail(error)
}

export async function duplicateSlide(slideId: string): Promise<string> {
  const { data, error } = await supabase.rpc('duplicate_slide', { p_slide_id: slideId })
  fail(error)
  return data as string
}

export async function deleteSlide(slideId: string): Promise<void> {
  const { error } = await supabase.rpc('delete_slide', { p_slide_id: slideId })
  fail(error)
}

export async function reorderSlides(presentationId: string, orderedIds: string[]): Promise<void> {
  const { error } = await supabase.rpc('reorder_slides', { p_presentation_id: presentationId, p_slide_ids: orderedIds })
  fail(error)
}
