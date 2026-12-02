export type SlideType =
  | 'heading' | 'text' | 'image'
  | 'word_cloud' | 'poll' | 'multi_poll' | 'quiz' | 'open_ended' | 'qa' | 'scale' | 'ranking'

export const INTERACTIVE_SLIDE_TYPES: SlideType[] = [
  'word_cloud', 'poll', 'multi_poll', 'quiz', 'open_ended', 'qa', 'scale', 'ranking',
]
export const CONTENT_SLIDE_TYPES: SlideType[] = ['heading', 'text', 'image']

export type Background = 'navy' | 'violet' | 'light'
