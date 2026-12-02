import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { newDraftSlide, type Slide } from '@/lib/slideConfig'

const svc = vi.hoisted(() => ({
  listSlides: vi.fn(), addSlide: vi.fn(), saveSlide: vi.fn(), duplicateSlide: vi.fn(), deleteSlide: vi.fn(), reorderSlides: vi.fn(),
  getPresentation: vi.fn(), updatePresentationMeta: vi.fn(), getOpenEvent: vi.fn(),
}))
vi.mock('@/services/slideService', () => ({
  listSlides: svc.listSlides, addSlide: svc.addSlide, saveSlide: svc.saveSlide,
  duplicateSlide: svc.duplicateSlide, deleteSlide: svc.deleteSlide, reorderSlides: svc.reorderSlides,
}))
vi.mock('@/services/presentationService', () => ({ getPresentation: svc.getPresentation, updatePresentationMeta: svc.updatePresentationMeta }))
vi.mock('@/services/eventService', () => ({ getOpenEvent: svc.getOpenEvent }))

import { useBuilder } from './useBuilder'

const slide = (id: string, position: number, type: Slide['type'] = 'poll'): Slide => ({ ...newDraftSlide(type, 'p1', id, position), title: `Q ${id}` })
let server: Slide[]

async function mount() {
  const hook = renderHook(() => useBuilder('p1'))
  await vi.waitFor(() => expect(hook.result.current.loading).toBe(false))
  return hook
}
const tick = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })

beforeEach(() => {
  vi.useFakeTimers()
  server = [slide('a', 0), slide('b', 1), slide('c', 2)]
  Object.values(svc).forEach((f) => f.mockReset())
  svc.getPresentation.mockResolvedValue({ id: 'p1', title: 'Deck', description: '' })
  svc.getOpenEvent.mockResolvedValue(null)
  svc.listSlides.mockImplementation(async () => structuredClone(server))
  svc.saveSlide.mockResolvedValue(undefined)
  svc.reorderSlides.mockResolvedValue(undefined)
  svc.updatePresentationMeta.mockResolvedValue(undefined)
})
afterEach(() => vi.useRealTimers())

describe('useBuilder', () => {
  it('loads slides and selects the first', async () => {
    const { result } = await mount()
    expect(result.current.slides.map((s) => s.id)).toEqual(['a', 'b', 'c'])
    expect(result.current.selectedId).toBe('a')
    expect(result.current.readOnly).toBe(false)
  })

  it('debounces edits into a single save of the latest content', async () => {
    const { result } = await mount()
    act(() => result.current.edit('a', (s) => ({ ...s, title: 'First' }) as Slide))
    act(() => result.current.edit('a', (s) => ({ ...s, title: 'First edit' }) as Slide))
    expect(result.current.saveState).toBe('unsaved')
    await tick(400); expect(svc.saveSlide).not.toHaveBeenCalled()
    await tick(500)
    expect(svc.saveSlide).toHaveBeenCalledTimes(1)
    expect(svc.saveSlide.mock.calls[0][0].title).toBe('First edit')
    expect(result.current.saveState).toBe('saved')
  })

  it('does not save invalid content and reports the error', async () => {
    const { result } = await mount()
    act(() => result.current.edit('a', (s) => ({ ...s, title: '   ' }) as Slide))
    await tick(900)
    expect(svc.saveSlide).not.toHaveBeenCalled()
    expect(result.current.saveState).toBe('error')
    expect(result.current.errorsById.a.title).toBeTruthy()
    // fixing it saves and clears the error state
    act(() => result.current.edit('a', (s) => ({ ...s, title: 'Fixed' }) as Slide))
    await tick(900)
    expect(svc.saveSlide).toHaveBeenCalledTimes(1)
    expect(result.current.saveState).toBe('saved')
  })

  it('saves a quiz that still lacks its answer, while flagging the answer', async () => {
    server = [slide('q', 0, 'quiz')]
    const { result } = await mount()
    act(() => result.current.edit('q', (s) => ({ ...s, title: 'Capital of France?' }) as Slide))
    await tick(900)
    expect(svc.saveSlide).toHaveBeenCalledTimes(1)
    expect(result.current.errorsById.q.answer).toBeTruthy()
  })

  it('shows a server failure and recovers on the next successful save', async () => {
    const { result } = await mount()
    svc.saveSlide.mockRejectedValueOnce(new Error('permission denied'))
    act(() => result.current.edit('a', (s) => ({ ...s, title: 'One' }) as Slide))
    await tick(900)
    expect(result.current.saveState).toBe('error')
    expect(result.current.saveMessage).toBe('permission denied')
    act(() => result.current.edit('a', (s) => ({ ...s, title: 'Two' }) as Slide))
    await tick(900)
    expect(result.current.saveState).toBe('saved')
  })

  it('flushes pending edits before a structural change', async () => {
    const { result } = await mount()
    svc.addSlide.mockImplementation(async () => { server.push(slide('d', 3)); return 'd' })
    act(() => result.current.edit('a', (s) => ({ ...s, title: 'Pending' }) as Slide))
    await act(async () => { await result.current.addSlide('text') })
    const saveOrder = svc.saveSlide.mock.invocationCallOrder[0]
    const addOrder = svc.addSlide.mock.invocationCallOrder[0]
    expect(saveOrder).toBeLessThan(addOrder)
    expect(result.current.selectedId).toBe('d')
    expect(result.current.slides).toHaveLength(4)
    // inserted after the previously selected slide (index 0 -> position 1)
    expect(svc.addSlide).toHaveBeenCalledWith('p1', 'text', 1)
  })

  it('reorders optimistically and sends the new id order', async () => {
    const { result } = await mount()
    await act(async () => { await result.current.moveSlide(0, 2) })
    expect(result.current.slides.map((s) => s.id)).toEqual(['b', 'c', 'a'])
    expect(svc.reorderSlides).toHaveBeenCalledWith('p1', ['b', 'c', 'a'])
  })

  it('rolls back to server order and reports an error when reorder fails', async () => {
    const { result } = await mount()
    svc.reorderSlides.mockRejectedValueOnce(new Error('presentation has an event in progress'))
    await act(async () => { await result.current.moveSlide(0, 2) })
    expect(result.current.slides.map((s) => s.id)).toEqual(['a', 'b', 'c'])
    expect(result.current.actionError).toMatch(/event in progress/)
  })

  it('selects a neighbour after deleting the selected slide', async () => {
    const { result } = await mount()
    act(() => result.current.selectSlide('b'))
    svc.deleteSlide.mockImplementation(async () => { server = server.filter((s) => s.id !== 'b') })
    await act(async () => { await result.current.deleteSlide('b') })
    expect(result.current.slides.map((s) => s.id)).toEqual(['a', 'c'])
    expect(result.current.selectedId).toBe('c')
  })

  it('keeps an unsaved invalid draft when the list reloads', async () => {
    const { result } = await mount()
    act(() => result.current.edit('b', (s) => ({ ...s, title: '' }) as Slide))
    svc.duplicateSlide.mockImplementation(async () => { server.push(slide('d', 3)); return 'd' })
    await act(async () => { await result.current.duplicateSlide('a') })
    expect(result.current.slides.find((s) => s.id === 'b')?.title).toBe('')
  })

  it('is read-only while an event is in progress', async () => {
    svc.getOpenEvent.mockResolvedValue({ id: 'e1', pin: '123456', status: 'live' })
    const { result } = await mount()
    expect(result.current.readOnly).toBe(true)
  })

  it('reports a missing presentation', async () => {
    svc.getPresentation.mockResolvedValue(null)
    const { result } = renderHook(() => useBuilder('nope'))
    await vi.waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.loadError).toMatch(/not found/i)
  })
})
