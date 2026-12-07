import { useId } from 'react'
import { cn } from '@/lib/utils'

/**
 * The ECHO mark: a voice (the dot) and the rings it sends out, each fainter than the last.
 * Decorative: the name next to it carries the meaning, so it is hidden from screen readers.
 */
export function EchoMark({ size = '1.55em', className }: { size?: number | string; className?: string }) {
  const gradient = `echo-${useId().replace(/[^a-zA-Z0-9]/g, '')}`
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" focusable="false" className={cn('shrink-0', className)}>
      <defs>
        <linearGradient id={gradient} x1="8" y1="4" x2="56" y2="60" gradientUnits="userSpaceOnUse">
          <stop stopColor="#8a63ff" />
          <stop offset="1" stopColor="#5a2de0" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill={`url(#${gradient})`} />
      <circle cx="20" cy="32" r="5.5" fill="#fff" />
      <g fill="none" stroke="#fff" strokeWidth="3.6" strokeLinecap="round">
        <path d="M27.7 22.8A12 12 0 0 1 27.7 41.2" />
        <path d="M32.9 16.7A20 20 0 0 1 32.9 47.3" opacity=".7" />
        <path d="M38 10.6A28 28 0 0 1 38 53.4" opacity=".4" />
      </g>
    </svg>
  )
}

/** Mark plus wordmark. `tone` is the colour of the name: dark on light surfaces, light on dark ones. */
export function Logo({ className, tone = 'dark' }: { className?: string; tone?: 'dark' | 'light' }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5 font-display text-lg font-extrabold tracking-[0.16em]', tone === 'light' ? 'text-white' : 'text-ink', className)}>
      <EchoMark />
      ECHO
    </span>
  )
}
