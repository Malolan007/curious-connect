import {
  ChartColumn, Cloud, Heading1, Image as ImageIcon, ListChecks, ListOrdered, MessageCircleQuestion,
  MessageSquareText, SlidersHorizontal, Trophy, Type, type LucideIcon,
} from 'lucide-react'
import type { SlideType } from '@/types/slides'

export interface SlideMeta { label: string; hint: string; icon: LucideIcon }

export const SLIDE_META: Record<SlideType, SlideMeta> = {
  word_cloud: { label: 'Word cloud', hint: 'Short answers grow bigger the more often they appear', icon: Cloud },
  poll: { label: 'Multiple choice', hint: 'Everyone picks one option', icon: ChartColumn },
  multi_poll: { label: 'Multiple selection', hint: 'Everyone can pick several options', icon: ListChecks },
  quiz: { label: 'Quiz', hint: 'Timed question with points and a leaderboard', icon: Trophy },
  open_ended: { label: 'Open-ended', hint: 'Free-text answers in a live feed', icon: MessageSquareText },
  qa: { label: 'Q&A', hint: 'Audience questions with upvotes', icon: MessageCircleQuestion },
  scale: { label: 'Scale', hint: 'Rate on a numeric scale', icon: SlidersHorizontal },
  ranking: { label: 'Ranking', hint: 'Put items in order of preference', icon: ListOrdered },
  heading: { label: 'Heading', hint: 'Title or section divider', icon: Heading1 },
  text: { label: 'Text', hint: 'A paragraph of explanation', icon: Type },
  image: { label: 'Image', hint: 'A picture from a web address', icon: ImageIcon },
}
