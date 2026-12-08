export type SlideType =
  | 'heading' | 'text' | 'image'
  | 'word_cloud' | 'poll' | 'multi_poll' | 'quiz' | 'open_ended' | 'qa' | 'scale' | 'ranking'

export const INTERACTIVE_SLIDE_TYPES: SlideType[] = [
  'word_cloud', 'poll', 'multi_poll', 'quiz', 'open_ended', 'qa', 'scale', 'ranking',
]
export const CONTENT_SLIDE_TYPES: SlideType[] = ['heading', 'text', 'image']

/**
 * 'shineon' is the built-in ECHO picture (the default). Then three solid colours, or 'image': a picture the presenter uploaded.
 * A slide can keep an uploaded picture while another background is selected.
 */
export type Background = 'shineon' | 'navy' | 'violet' | 'light' | 'image'
