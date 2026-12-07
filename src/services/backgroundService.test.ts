import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({
  upload: vi.fn(), getUser: vi.fn(), getPublicUrl: vi.fn((p: string) => ({ data: { publicUrl: `https://files.example/${p}` } })),
}))
vi.mock('@/lib/supabase', () => ({
  supabase: { auth: { getUser: h.getUser }, storage: { from: vi.fn(() => ({ upload: h.upload, getPublicUrl: h.getPublicUrl })) } },
}))
import { BACKGROUND_PATH_PATTERN } from '@/lib/slideConfig'
import { backgroundUrl, uploadBackground } from './backgroundService'

const USER = '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d'
const png = (bytes = 100) => new File([new Uint8Array(bytes)], 'pic.png', { type: 'image/png' })

beforeEach(() => {
  h.upload.mockReset().mockResolvedValue({ data: {}, error: null })
  h.getUser.mockReset().mockResolvedValue({ data: { user: { id: USER } } })
})

describe('uploadBackground', () => {
  it('stores the picture in the signed-in presenter\'s own folder under a random name', async () => {
    const path = await uploadBackground(png())
    expect(path.startsWith(`${USER}/`)).toBe(true)
    expect(path.endsWith('.png')).toBe(true)
    expect(path).toMatch(BACKGROUND_PATH_PATTERN)            // a slide will accept the path it gets back
    expect(h.upload).toHaveBeenCalledWith(path, expect.any(File), { contentType: 'image/png', cacheControl: '31536000', upsert: false })
  })

  it('uses a different name every time, so nothing is overwritten', async () => {
    const a = await uploadBackground(png()); const b = await uploadBackground(png())
    expect(a).not.toBe(b)
  })

  it.each([['image/jpeg', 'jpg'], ['image/webp', 'webp']])('names %s files .%s', async (type, ext) => {
    expect((await uploadBackground(new File([new Uint8Array(10)], 'x', { type }))).endsWith(`.${ext}`)).toBe(true)
  })

  it('refuses the wrong type, an oversized file and a signed-out presenter without calling storage', async () => {
    await expect(uploadBackground(new File([new Uint8Array(10)], 'x.gif', { type: 'image/gif' }))).rejects.toThrow(/JPG, PNG or WebP/)
    await expect(uploadBackground(png(5 * 1024 * 1024 + 1))).rejects.toThrow(/over 5 MB/)
    h.getUser.mockResolvedValue({ data: { user: null } })
    await expect(uploadBackground(png())).rejects.toThrow(/signed out/)
    expect(h.upload).not.toHaveBeenCalled()
  })

  it('reports what storage said when it refuses', async () => {
    h.upload.mockResolvedValue({ data: null, error: { message: 'new row violates row-level security policy' } })
    await expect(uploadBackground(png())).rejects.toThrow('Could not upload the picture: new row violates row-level security policy')
  })
})

describe('backgroundUrl', () => {
  it('asks storage for the public address, so the stored path works on any deployment', () => {
    expect(backgroundUrl(`${USER}/abc.png`)).toBe(`https://files.example/${USER}/abc.png`)
  })
})
