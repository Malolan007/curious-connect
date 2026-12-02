import { Navigate, useLocation } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import type { ReactNode } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import { isSupabaseConfigured } from '@/lib/supabase'
import { SetupNotice } from './SetupNotice'

export function RequireAuth({ children }: { children: ReactNode }) {
  const { session, loading } = useAuth()
  const location = useLocation()

  if (!isSupabaseConfigured) return <div className="p-8"><SetupNotice /></div>
  if (loading) {
    return <div className="grid min-h-dvh place-items-center"><Loader2 className="size-6 animate-spin text-signal" aria-label="Loading" /></div>
  }
  if (!session) return <Navigate to="/admin/login" replace state={{ from: location.pathname }} />
  return <>{children}</>
}
