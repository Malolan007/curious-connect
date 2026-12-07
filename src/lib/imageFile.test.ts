import { afterEach, describe, expect, it, vi } from 'vitest'
import { MAX_SOURCE_BYTES, MAX_UPLOAD_BYTES, checkImageFile, fitWithin, prepareBackground } from './imageFile'

const file = (type: string, bytes: number, name = 'p') => new File([new Uint8Array(bytes)], name, { type })

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('checkImageFile', () => {
  it.each(['image/jpeg', 'image/png', 'image/webp'])('accepts %s', (type) => {
    expect(checkImageFile({ type, size: 1000 })).toBeNull()
  })
  it.each(['image/gif', 'image/svg+xml', 'application/pdf', 'text/html', ''])('refuses %j', (type) => {
    expect(checkImageFile({ type, size: 1000 })).toMatch(/JPG, PNG or WebP/)
  })
  it('refuses empty and oversized files', () => {
    expect(checkImageFile({ type: 'image/png', size: 0 })).toMatch(/empty/)
    expect(checkImageFile({ type: 'image/png', size: MAX_SOURCE_BYTES + 1 })).toMatch(/too large/)
    expect(checkImageFile({ type: 'image/png', size: MAX_SOURCE_BYTES })).toBeNull()
  })
})

describe('fitWithin', () => {
  it('shrinks to fit the box and keeps the shape', () => {
    expect(fitWithin(3840, 2160)).toEqual({ width: 1920, height: 1080 })
    expect(fitWithin(4000, 1000)).toEqual({ width: 1920, height: 480 })
    expect(fitWithin(1000, 4000)).toEqual({ width: 270, height: 1080 })
  })
  it('never enlarges', () => {
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 })
  })
  it('never returns a zero size', () => {
    expect(fitWithin(100000, 1).height).toBeGreaterThanOrEqual(1)
  })
})

describe('prepareBackground', () => {
  it('refuses a file of the wrong type before doing anything else', async () => {
    const decode = vi.fn(); vi.stubGlobal('createImageBitmap', decode)
    await expect(prepareBackground(file('image/gif', 100))).rejects.toThrow(/JPG, PNG or WebP/)
    expect(decode).not.toHaveBeenCalled()
  })

  it('uploads a sensible picture untouched', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn(async () => ({ width: 1280, height: 720, close: vi.fn() })))
    const f = file('image/jpeg', 300_000)
    expect(await prepareBackground(f)).toBe(f)
  })

  it('shrinks a large picture to a JPEG within the box', async () => {
    const close = vi.fn()
    vi.stubGlobal('createImageBitmap', vi.fn(async () => ({ width: 4000, height: 3000, close })))
    const drawn: unknown[][] = []
    const ctx = { fillRect: vi.fn(), drawImage: (...a: unknown[]) => drawn.push(a), fillStyle: '' }
    const canvas = { width: 0, height: 0, getContext: () => ctx, toBlob: (cb: (b: Blob | null) => void, type: string) => cb(new Blob([new Uint8Array(400_000)], { type })) }
    vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => (tag === 'canvas' ? canvas : document.createElementNS('http://www.w3.org/1999/xhtml', tag))) as never)

    const out = await prepareBackground(file('image/png', 4 * 1024 * 1024))
    expect(out.type).toBe('image/jpeg')
    expect(out.size).toBe(400_000)
    expect([canvas.width, canvas.height]).toEqual([1440, 1080])      // 4000x3000 fits 1920x1080 at 36 percent of the height
    expect(drawn[0].slice(1)).toEqual([0, 0, 1440, 1080])            // drawn at the reduced size
    expect(close).toHaveBeenCalled()                                 // the decoded picture is released
  })

  it('tries lower quality, then gives up, when the result is still over 5 MB', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn(async () => ({ width: 4000, height: 3000, close: vi.fn() })))
    const qualities: number[] = []
    const canvas = {
      width: 0, height: 0, getContext: () => ({ fillRect: vi.fn(), drawImage: vi.fn(), fillStyle: '' }),
      toBlob: (cb: (b: Blob | null) => void, _t: string, q: number) => { qualities.push(q); cb(new Blob([new Uint8Array(MAX_UPLOAD_BYTES + 1)])) },
    }
    vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => (tag === 'canvas' ? canvas : document.createElementNS('http://www.w3.org/1999/xhtml', tag))) as never)
    await expect(prepareBackground(file('image/jpeg', 8 * 1024 * 1024))).rejects.toThrow(/still too large/)
    expect(qualities).toEqual([0.85, 0.7, 0.55])
  })

  it('without picture decoding, uploads a small file as it is and refuses a big one', async () => {
    vi.stubGlobal('createImageBitmap', undefined)
    const small = file('image/png', 1_000_000)
    expect(await prepareBackground(small)).toBe(small)
    await expect(prepareBackground(file('image/png', MAX_UPLOAD_BYTES + 1))).rejects.toThrow(/cannot shrink/)
  })

  it('when decoding fails, behaves the same way', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn(async () => { throw new Error('bad picture') }))
    const small = file('image/webp', 5000)
    expect(await prepareBackground(small)).toBe(small)
  })
})
