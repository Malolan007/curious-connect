export type SlideType =
  | 'heading' | 'text' | 'image'
  | 'word_cloud' | 'poll' | 'multi_poll' | 'quiz' | 'open_ended' | 'qa' | 'scale' | 'ranking'

export const INTERACTIVE_SLIDE_TYPES: SlideType[] = [
  'word_cloud', 'poll', 'multi_poll', 'quiz', 'open_ended', 'qa', 'scale', 'ranking',
]
export const CONTENT_SLIDE_TYPES: SlideType[] = ['heading', 'text', 'image']

/** Three colours, or an uploaded picture. A slide can keep an uploaded picture while a colour is selected. */
export type Background = 'navy' | 'violet' | 'light' | 'image'
