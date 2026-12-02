import { useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Loader2 } from 'lucide-react'
import { Logo } from '@/components/common/Logo'
import { SetupNotice } from '@/components/common/SetupNotice'
import { useAuth } from '@/contexts/AuthContext'
import { isSupabaseConfigured, supabase } from '@/lib/supabase'
import { credentialsSchema, type Credentials } from '@/lib/validation'
import { errorMessage } from '@/lib/utils'

export default function LoginPage() {
  const { session } = useAuth()
  const navigate = useNavigate()
  const from = (useLocation().state as { from?: string } | null)?.from ?? '/admin'
  const [mode, setMode] = useState<'signin' | 'signup'>('signin')
  const [message, setMessage] = useState<{ kind: 'error' | 'info'; text: string } | null>(null)
  const { register, handleSubmit, formState: { errors, isSubmitting } } =
    useForm<Credentials>({ resolver: zodResolver(credentialsSchema) })

  if (session) return <Navigate to={from} replace />

  const onSubmit = async (values: Credentials) => {
    setMessage(null)
    if (mode === 'signin') {
      const { error } = await supabase.auth.signInWithPassword(values)
      if (error) setMessage({ kind: 'error', text: error.message })
      else navigate(from, { replace: true })
    } else {
      const { data, error } = await supabase.auth.signUp(values)
      if (error) setMessage({ kind: 'error', text: errorMessage(error) })
      else if (!data.session) setMessage({ kind: 'info', text: 'Account created. Check your email to confirm it, then sign in.' })
    }
  }

  return (
    <div className="grid min-h-dvh place-items-center bg-mist px-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex justify-center"><Logo className="text-2xl" /></div>
        {!isSupabaseConfigured && <div className="mb-4"><SetupNotice /></div>}
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4 rounded-3xl border border-line bg-paper p-6 shadow-sm">
          <h1 className="font-display text-2xl font-bold">{mode === 'signin' ? 'Sign in to present' : 'Create a presenter account'}</h1>
          <div>
            <label htmlFor="email" className="mb-1.5 block text-sm font-medium">Email</label>
            <input id="email" type="email" autoComplete="email" className="field" {...register('email')} />
            {errors.email && <p className="mt-1 text-sm text-stop">{errors.email.message}</p>}
          </div>
          <div>
            <label htmlFor="password" className="mb-1.5 block text-sm font-medium">Password</label>
            <input id="password" type="password" autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} className="field" {...register('password')} />
            {errors.password && <p className="mt-1 text-sm text-stop">{errors.password.message}</p>}
          </div>
          {message && (
            <p role={message.kind === 'error' ? 'alert' : 'status'} className={message.kind === 'error' ? 'text-sm text-stop' : 'text-sm text-go'}>{message.text}</p>
          )}
          <button type="submit" disabled={isSubmitting || !isSupabaseConfigured} className="btn-primary w-full">
            {isSubmitting && <Loader2 className="size-4 animate-spin" aria-hidden />}
            {mode === 'signin' ? 'Sign in' : 'Create account'}
          </button>
          <button type="button" className="w-full text-sm text-signal hover:underline" onClick={() => { setMode(mode === 'signin' ? 'signup' : 'signin'); setMessage(null) }}>
            {mode === 'signin' ? 'Need an account? Create one' : 'Have an account? Sign in'}
          </button>
        </form>
      </div>
    </div>
  )
}
