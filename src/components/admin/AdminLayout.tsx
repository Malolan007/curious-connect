import { Link, Outlet } from 'react-router-dom'
import { LogOut, Presentation } from 'lucide-react'
import { Logo } from '@/components/common/Logo'
import { useAuth } from '@/contexts/AuthContext'

export function AdminLayout() {
  const { session, signOut } = useAuth()
  return (
    <div className="min-h-dvh bg-mist">
      <header className="sticky top-0 z-10 border-b border-line bg-paper/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link to="/admin" aria-label="RR-Connect dashboard"><Logo /></Link>
          <div className="flex items-center gap-3 text-sm">
            <span className="hidden text-ink/60 sm:inline">{session?.user.email}</span>
            <button type="button" className="btn-quiet" onClick={() => void signOut()}>
              <LogOut className="size-4" aria-hidden /> Sign out
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <Outlet />
      </main>
      <span className="sr-only"><Presentation aria-hidden /></span>
    </div>
  )
}
