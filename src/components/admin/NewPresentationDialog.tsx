import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Loader2 } from 'lucide-react'
import { Dialog } from '@/components/common/Dialog'
import { errorMessage } from '@/lib/utils'

const schema = z.object({
  title: z.string().trim().min(1, 'Give your presentation a title').max(120, 'Keep it under 120 characters'),
  description: z.string().trim().max(1000, 'Keep it under 1000 characters'),
})
type Values = z.infer<typeof schema>

export function NewPresentationDialog({ open, onClose, onCreate }: {
  open: boolean; onClose: () => void; onCreate: (v: Values) => Promise<void>
}) {
  const [error, setError] = useState<string | null>(null)
  const { register, handleSubmit, formState: { errors, isSubmitting } } =
    useForm<Values>({ resolver: zodResolver(schema), defaultValues: { title: '', description: '' } })

  const submit = async (v: Values) => {
    setError(null)
    try { await onCreate(v) } catch (e) { setError(errorMessage(e)) }
  }

  return (
    <Dialog open={open} onClose={onClose} title="New presentation">
      <form onSubmit={handleSubmit(submit)} noValidate className="space-y-4">
        <div>
          <label htmlFor="np-title" className="mb-1.5 block text-sm font-semibold">Title</label>
          <input id="np-title" autoFocus className="field" placeholder="Quarterly town hall" {...register('title')} />
          {errors.title && <p role="alert" className="mt-1 text-xs font-medium text-stop">{errors.title.message}</p>}
        </div>
        <div>
          <label htmlFor="np-desc" className="mb-1.5 block text-sm font-semibold">Description (optional)</label>
          <textarea id="np-desc" rows={3} className="field" {...register('description')} />
          {errors.description && <p role="alert" className="mt-1 text-xs font-medium text-stop">{errors.description.message}</p>}
        </div>
        {error && <p role="alert" className="text-sm text-stop">{error}</p>}
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className="btn-quiet" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn-primary" disabled={isSubmitting}>
            {isSubmitting && <Loader2 className="size-4 animate-spin" aria-hidden />} Create and open builder
          </button>
        </div>
      </form>
    </Dialog>
  )
}
