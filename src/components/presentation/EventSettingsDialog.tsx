import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Toggle, NumberField } from '@/components/activities/fields'
import { Dialog } from '@/components/common/Dialog'
import { errorMessage } from '@/lib/utils'
import { getEventSettings, updateEventSettings } from '@/services/eventService'
import type { EventSettings } from '@/types/results'

/** Settings apply to people who join from now on; people already in keep their session. */
export function EventSettingsDialog({ open, eventId, onClose }: { open: boolean; eventId: string; onClose: () => void }) {
  const [settings, setSettings] = useState<EventSettings | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    let active = true
    setSettings(null); setError(null)
    getEventSettings(eventId).then((s) => { if (active) setSettings(s) }).catch((e) => { if (active) setError(errorMessage(e)) })
    return () => { active = false }
  }, [open, eventId])

  const invalid = settings !== null && !(Number.isInteger(settings.max_participants) && settings.max_participants >= 1 && settings.max_participants <= 1000)
  const save = async () => {
    if (!settings || invalid) return
    setSaving(true); setError(null)
    try { await updateEventSettings(eventId, settings); onClose() } catch (e) { setError(errorMessage(e)) } finally { setSaving(false) }
  }

  return (
    <Dialog open={open} onClose={onClose} title="Event settings">
      {!settings && !error && <Loader2 className="size-5 animate-spin text-signal" aria-label="Loading settings" />}
      {settings && (
        <div className="space-y-5">
          <Toggle label="Ask participants for a name" hint="When off, everyone joins anonymously and Q&A questions are anonymous." checked={settings.allow_names} onChange={(allow_names) => setSettings({ ...settings, allow_names })} />
          <Toggle label="Block profanity" hint="A basic word filter on names, words, answers and questions." checked={settings.profanity_filter} onChange={(profanity_filter) => setSettings({ ...settings, profanity_filter })} />
          <NumberField label="Maximum participants" value={settings.max_participants} min={1} max={1000} hint="New people are turned away once this many have joined. The tested target is 100."
            error={invalid ? 'Use a whole number from 1 to 1000' : undefined} onChange={(max_participants) => setSettings({ ...settings, max_participants })} />
          <p className="text-xs text-ink/55">Changes apply to people who join from now on.</p>
        </div>
      )}
      {error && <p role="alert" className="mt-3 text-sm text-stop">{error}</p>}
      <div className="mt-6 flex justify-end gap-2">
        <button type="button" className="btn-quiet" onClick={onClose}>Cancel</button>
        <button type="button" className="btn-primary" disabled={!settings || saving || invalid} onClick={() => void save()}>
          {saving && <Loader2 className="size-4 animate-spin" aria-hidden />} Save
        </button>
      </div>
    </Dialog>
  )
}
