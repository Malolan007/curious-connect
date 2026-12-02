import { useCallback, useEffect, useRef, useState } from 'react'
import { convertSlide, isSaveable, validateSlide, type Slide, type SlideErrors } from '@/lib/slideConfig'
import { getOpenEvent, type OpenEvent } from '@/services/eventService'
import { getPresentation, updatePresentationMeta, type PresentationMeta } from '@/services/presentationService'
import * as slides from '@/services/slideService'
import type { SlideType } from '@/types/slides'
import { errorMessage } from '@/lib/utils'

export type SaveState = 'saved' | 'unsaved' | 'saving' | 'error'
const AUTOSAVE_MS = 800

/**
 * Owns the builder's state. Content edits are applied locally at once and saved in the
 * background (debounced, validated first). Structural changes (add, duplicate, delete, reorder)
 * go through atomic database functions, so the database stays the source of truth.
 */
export function useBuilder(presentationId: string) {
  const [meta, setMeta] = useState<PresentationMeta | null>(null)
  const [slideList, setSlideList] = useState<Slide[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [openEvent, setOpenEvent] = useState<OpenEvent | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saveState, setSaveState] = useState<SaveState>('saved')
  const [saveMessage, setSaveMessage] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [errorsById, setErrorsById] = useState<Record<string, SlideErrors>>({})

  const slidesRef = useRef<Slide[]>([])
  const dirty = useRef(new Set<string>())
  const versions = useRef(new Map<string, number>())
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>())
  const inFlight = useRef(0)

  const commit = useCallback((next: Slide[]) => { slidesRef.current = next; setSlideList(next) }, [])

  const settle = useCallback(() => {
    if (inFlight.current > 0) return
    setSaveState(dirty.current.size > 0 ? 'unsaved' : 'saved')
  }, [])

  // ---------- load ----------
  useEffect(() => {
    let active = true
    setLoading(true)
    Promise.all([getPresentation(presentationId), slides.listSlides(presentationId), getOpenEvent(presentationId)])
      .then(([m, s, ev]) => {
        if (!active) return
        if (!m) { setLoadError('This presentation was not found, or you do not have access to it.'); return }
        setMeta(m); commit(s); setOpenEvent(ev); setSelectedId(s[0]?.id ?? null)
      })
      .catch((e) => { if (active) setLoadError(errorMessage(e)) })
      .finally(() => { if (active) setLoading(false) })
    const pending = timers.current
    return () => { active = false; pending.forEach(clearTimeout) }
  }, [presentationId, commit])

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (dirty.current.size > 0) e.preventDefault() }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [])

  // ---------- saving ----------
  /** Slides whose last save attempt failed or could not start (invalid). Keeps the status on "error". */
  const failed = useRef(new Set<string>())

  const persist = useCallback(async (id: string): Promise<boolean> => {
    const slide = slidesRef.current.find((s) => s.id === id)
    if (!slide) { dirty.current.delete(id); failed.current.delete(id); return true }
    const errors = validateSlide(slide)
    setErrorsById((prev) => ({ ...prev, [id]: errors }))
    if (!isSaveable(slide, errors)) {
      failed.current.add(id)
      setSaveState('error'); setSaveMessage('Fix the highlighted fields to save this slide')
      return false
    }
    const version = versions.current.get(id) ?? 0
    inFlight.current += 1
    setSaveState('saving'); setSaveMessage(null)
    try {
      await slides.saveSlide(slide)
      failed.current.delete(id)
      if ((versions.current.get(id) ?? 0) === version) dirty.current.delete(id)
      return true
    } catch (e) {
      failed.current.add(id)
      setSaveState('error'); setSaveMessage(errorMessage(e))
      return false
    } finally {
      inFlight.current -= 1
      if (failed.current.size === 0) settle()
    }
  }, [settle])

  const schedule = useCallback((id: string) => {
    const existing = timers.current.get(id)
    if (existing) clearTimeout(existing)
    timers.current.set(id, setTimeout(() => { timers.current.delete(id); void persist(id) }, AUTOSAVE_MS))
    setSaveState('unsaved')
  }, [persist])

  /** Save everything pending right now. Returns false if something could not be saved. */
  const flush = useCallback(async (): Promise<boolean> => {
    timers.current.forEach(clearTimeout); timers.current.clear()
    let ok = true
    for (const id of [...dirty.current]) { if (!(await persist(id))) ok = false }
    return ok
  }, [persist])

  const edit = useCallback((id: string, update: (s: Slide) => Slide) => {
    commit(slidesRef.current.map((s) => (s.id === id ? update(s) : s)))
    versions.current.set(id, (versions.current.get(id) ?? 0) + 1)
    dirty.current.add(id)
    const slide = slidesRef.current.find((s) => s.id === id)
    if (slide) setErrorsById((prev) => ({ ...prev, [id]: validateSlide(slide) }))
    schedule(id)
  }, [commit, schedule])

  const changeType = useCallback((id: string, type: SlideType) => edit(id, (s) => convertSlide(s, type)), [edit])

  // ---------- structure ----------
  const reload = useCallback(async () => {
    const server = await slides.listSlides(presentationId)
    // keep local drafts that could not be saved yet; take positions from the server
    commit(server.map((s) => {
      const local = dirty.current.has(s.id) ? slidesRef.current.find((l) => l.id === s.id) : undefined
      return local ? ({ ...local, position: s.position } as Slide) : s
    }))
    return server
  }, [presentationId, commit])

  const run = useCallback(async (op: () => Promise<void>) => {
    setBusy(true); setActionError(null)
    try { await op() } catch (e) { setActionError(errorMessage(e)); try { await reload() } catch { /* keep current view */ } }
    finally { setBusy(false) }
  }, [reload])

  const addSlide = useCallback((type: SlideType) => run(async () => {
    await flush()
    const index = slidesRef.current.findIndex((s) => s.id === selectedId)
    const id = await slides.addSlide(presentationId, type, index >= 0 ? index + 1 : undefined)
    await reload(); setSelectedId(id)
  }), [run, flush, presentationId, reload, selectedId])

  const duplicateSlide = useCallback((id: string) => run(async () => {
    await flush()
    const copy = await slides.duplicateSlide(id)
    await reload(); setSelectedId(copy)
  }), [run, flush, reload])

  const deleteSlide = useCallback((id: string) => run(async () => {
    await flush()
    const index = slidesRef.current.findIndex((s) => s.id === id)
    await slides.deleteSlide(id)
    dirty.current.delete(id); failed.current.delete(id)
    const server = await reload()
    if (selectedId === id) setSelectedId(server[Math.min(index, server.length - 1)]?.id ?? null)
  }), [run, flush, reload, selectedId])

  const moveSlide = useCallback((fromIndex: number, toIndex: number) => run(async () => {
    if (fromIndex === toIndex) return
    const next = [...slidesRef.current]
    const [moved] = next.splice(fromIndex, 1)
    next.splice(toIndex, 0, moved)
    commit(next.map((s, i) => ({ ...s, position: i }) as Slide))    // optimistic
    await slides.reorderSlides(presentationId, next.map((s) => s.id))
  }), [run, commit, presentationId])

  // ---------- presentation details ----------
  const setTitle = useCallback((title: string) => setMeta((m) => (m ? { ...m, title } : m)), [])
  const commitTitle = useCallback(async () => {
    if (!meta) return
    const title = meta.title.trim()
    if (!title) { setActionError('The presentation needs a title.'); return }
    try { await updatePresentationMeta(presentationId, { title }) } catch (e) { setActionError(errorMessage(e)) }
  }, [meta, presentationId])

  const setDescription = useCallback((description: string) => setMeta((m) => (m ? { ...m, description } : m)), [])
  const commitDescription = useCallback(async () => {
    if (!meta) return
    try { await updatePresentationMeta(presentationId, { description: meta.description.trim() }) } catch (e) { setActionError(errorMessage(e)) }
  }, [meta, presentationId])

  const refreshEvent = useCallback(async () => setOpenEvent(await getOpenEvent(presentationId)), [presentationId])

  return {
    meta, slides: slideList, selectedId, selected: slideList.find((s) => s.id === selectedId) ?? null,
    selectSlide: setSelectedId, openEvent, readOnly: openEvent !== null, loading, loadError,
    saveState, saveMessage, actionError, clearActionError: () => setActionError(null), busy, errorsById,
    edit, changeType, addSlide, duplicateSlide, deleteSlide, moveSlide, flush, setTitle, commitTitle, setDescription, commitDescription, refreshEvent,
  }
}
