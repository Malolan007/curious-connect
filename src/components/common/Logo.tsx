import { cn } from '@/lib/utils'

export function Logo({ className, tone = 'dark' }: { className?: string; tone?: 'dark' | 'light' }) {
  return (
    <span className={cn('inline-flex items-center gap-2 font-display text-lg font-bold', tone === 'light' ? 'text-white' : 'text-ink', className)}>
      <svg width="26" height="26" viewBox="0 0 64 64" aria-hidden="true">
        <rect width="64" height="64" rx="16" fill={tone === 'light' ? '#6a3df0' : '#14122b'} />
        <circle cx="22" cy="32" r="8" fill="#b9a4ff" />
        <circle cx="42" cy="32" r="8" fill={tone === 'light' ? '#fff' : '#6a3df0'} />
        <path d="M22 32h20" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
      </svg>
      RR-Connect
    </span>
  )
}
