import { DEFAULT_BACKGROUND, type SlideConfigMap } from '@/lib/slideConfig'

// Surface, text and accent classes for each slide background. Sizes use cqw, so they scale with the stage.
export const THEMES = {
  navy: { surface: 'bg-ink text-white', muted: 'text-white/60', row: 'border-white/15 bg-white/5', badge: 'bg-lilac text-ink', bar: 'bg-white/10' },
  violet: { surface: 'bg-signal text-white', muted: 'text-white/75', row: 'border-white/25 bg-white/10', badge: 'bg-white text-signal', bar: 'bg-white/15' },
  light: { surface: 'bg-white text-ink', muted: 'text-ink/55', row: 'border-line bg-mist', badge: 'bg-signal text-white', bar: 'bg-signal-soft' },
  // Over a picture: white text, and panels that add their own dark tint so they stay readable on a busy photo.
  shineon: { surface: 'bg-ink text-white', muted: 'text-white/80', row: 'border-white/25 bg-black/35', badge: 'bg-lilac text-ink', bar: 'bg-black/35' },
  image: { surface: 'bg-ink text-white', muted: 'text-white/80', row: 'border-white/25 bg-black/35', badge: 'bg-lilac text-ink', bar: 'bg-black/35' },
} as const

export type SlideTheme = (typeof THEMES)[keyof typeof THEMES]

/** The theme for a slide's design. Slides with no background recorded get the default one. */
export const themeFor = (design: SlideConfigMap['heading']['design']): SlideTheme => THEMES[design?.background ?? DEFAULT_BACKGROUND]
