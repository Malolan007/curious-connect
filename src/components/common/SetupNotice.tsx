import { TriangleAlert } from 'lucide-react'

export function SetupNotice() {
  return (
    <div role="alert" className="mx-auto flex max-w-xl gap-3 rounded-2xl border border-warn/40 bg-warn/10 p-4 text-sm text-ink">
      <TriangleAlert className="mt-0.5 size-5 shrink-0 text-warn" aria-hidden />
      <div>
        <p className="font-semibold">Supabase is not configured</p>
        <p className="mt-1 text-ink/80">
          Copy <code>.env.example</code> to <code>.env</code>, set <code>VITE_SUPABASE_URL</code> and{' '}
          <code>VITE_SUPABASE_ANON_KEY</code>, then restart the dev server.
        </p>
      </div>
    </div>
  )
}
