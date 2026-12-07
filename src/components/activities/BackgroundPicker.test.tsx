import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ uploadBackground: vi.fn() }))
vi.mock('@/services/backgroundService', () => ({
  uploadBackground: h.uploadBackground,
  backgroundUrl: (p: string) => `https://files.example/${p}`,
}))
import { BackgroundPicker, type Design } from './BackgroundPicker'

const PATH = '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d/3f2a9c1e-5b7d-4e86-9a10-c2d4e6f80a12.jpg'
const NEW_PATH = '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d/aaaaaaaa-5b7d-4e86-9a10-c2d4e6f80a12.png'
const picture = (type = 'image/png', name = 'p.png') => new File([new Uint8Array(2000)], name, { type })

/** Holds the design in state the way the builder does, and records every value it takes. */
function Harness({ initial, seen }: { initial: Design; seen: Design[] }) {
  const [design, setDesign] = useState<Design>(initial)
  return <BackgroundPicker design={design} onChange={(update) => setDesign((d) => { const n = update(d); seen.push(n); return n })} />
}
const setup = (initial: Design) => {
  const seen: Design[] = []
  render(<Harness initial={initial} seen={seen} />)
  return { seen, last: () => seen[seen.length - 1], user: userEvent.setup({ applyAccept: false }) }
}
const chooser = () => screen.getByTestId('background-file')

beforeEach(() => h.uploadBackground.mockReset().mockResolvedValue(NEW_PATH))

describe('colours', () => {
  it('offers the three colours and no Image option until a picture exists', () => {
    setup({ background: 'navy' })
    expect(screen.getAllByRole('radio').map((r) => (r as HTMLInputElement).value)).toEqual(['navy', 'violet', 'light'])
    expect(screen.getByRole('radio', { name: 'Navy' })).toBeChecked()
    expect(screen.getByRole('button', { name: /upload an image/i })).toBeInTheDocument()
  })

  it('defaults to navy when the slide has no design yet', () => {
    setup(undefined)
    expect(screen.getByRole('radio', { name: 'Navy' })).toBeChecked()
  })

  it('switching colour changes only the colour', async () => {
    const { user, last } = setup({ background: 'navy' })
    await user.click(screen.getByRole('radio', { name: 'Light' }))
    expect(last()).toEqual({ background: 'light' })
    expect(screen.getByRole('radio', { name: 'Light' })).toBeChecked()
  })
})

describe('uploading', () => {
  it('uploads the chosen file, then switches the slide to it with the default darkening', async () => {
    const { user, last } = setup({ background: 'violet' })
    const file = picture()
    await user.upload(chooser(), file)
    await waitFor(() => expect(last()).toEqual({ background: 'image', image_path: NEW_PATH, dim: 40 }))
    expect(h.uploadBackground).toHaveBeenCalledWith(file)
    expect(screen.getByRole('radio', { name: 'Image' })).toBeChecked()
    expect(screen.getByRole('img', { name: /uploaded background/i })).toHaveAttribute('src', `https://files.example/${NEW_PATH}`)
  })

  it('shows progress while uploading and does not let a second upload start', async () => {
    let finish: (p: string) => void = () => {}
    h.uploadBackground.mockReturnValue(new Promise<string>((r) => { finish = r }))
    const { user } = setup({ background: 'navy' })
    await user.upload(chooser(), picture())
    expect(await screen.findByRole('status')).toHaveTextContent(/uploading/i)
    expect(screen.getByRole('button', { name: /upload an image/i })).toBeDisabled()
    finish(NEW_PATH)
    await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument())
  })

  it('tells the presenter when the file is the wrong type, and changes nothing', async () => {
    const { user, seen } = setup({ background: 'navy' })
    await user.upload(chooser(), picture('image/gif', 'x.gif'))
    expect(await screen.findByRole('alert')).toHaveTextContent('Choose a JPG, PNG or WebP picture.')
    expect(h.uploadBackground).not.toHaveBeenCalled()
    expect(seen).toEqual([])
  })

  it('shows the reason when storage refuses, and keeps the current background', async () => {
    // One-shot: with this Vitest version a permanent rejecting mock layered over the default fails the test by itself.
    h.uploadBackground.mockImplementationOnce(async () => { throw new Error('Could not upload the picture: The object exceeded the maximum allowed size') })
    const { user, seen } = setup({ background: 'light' })
    await user.upload(chooser(), picture())
    expect(await screen.findByRole('alert')).toHaveTextContent(/maximum allowed size/)
    expect(seen).toEqual([])
    expect(screen.getByRole('radio', { name: 'Light' })).toBeChecked()
  })

  it('clears an earlier error when the next attempt starts', async () => {
    h.uploadBackground.mockImplementationOnce(async () => { throw new Error('boom') })
    const { user } = setup({ background: 'navy' })
    await user.upload(chooser(), picture())
    expect(await screen.findByRole('alert')).toHaveTextContent('boom')
    await user.upload(chooser(), picture())
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
  })
})

describe('with a picture', () => {
  const withPicture: Design = { background: 'image', image_path: PATH, dim: 55 }

  it('shows the picture, an Image option that is selected, and the darkening', () => {
    setup(withPicture)
    expect(screen.getByRole('radio', { name: 'Image' })).toBeChecked()
    expect(screen.getByRole('img', { name: /uploaded background/i })).toHaveAttribute('src', `https://files.example/${PATH}`)
    expect(screen.getByRole('slider', { name: /darken/i })).toHaveValue('55')
    expect(screen.queryByRole('button', { name: /upload an image/i })).not.toBeInTheDocument()
  })

  it('keeps the picture when switching to a colour, and can switch back', async () => {
    const { user, last } = setup(withPicture)
    await user.click(screen.getByRole('radio', { name: 'Violet' }))
    expect(last()).toEqual({ background: 'violet', image_path: PATH, dim: 55 })
    expect(screen.getByRole('radio', { name: 'Image' })).toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: 'Image' }))
    expect(last()).toEqual({ background: 'image', image_path: PATH, dim: 55 })
  })

  it('Replace uploads a new picture and keeps the chosen darkening', async () => {
    const { user, last } = setup(withPicture)
    await user.upload(chooser(), picture())
    await waitFor(() => expect(last()).toEqual({ background: 'image', image_path: NEW_PATH, dim: 55 }))
  })

  it('Remove drops the picture and returns to a colour', async () => {
    const { user, last } = setup(withPicture)
    await user.click(screen.getByRole('button', { name: /remove image/i }))
    expect(last()).toEqual({ background: 'navy' })
    expect(screen.queryByRole('radio', { name: 'Image' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /upload an image/i })).toBeInTheDocument()
  })

  it('Remove keeps a colour that was already chosen', async () => {
    const { user, last } = setup({ background: 'light', image_path: PATH, dim: 10 })
    await user.click(screen.getByRole('button', { name: /remove image/i }))
    expect(last()).toEqual({ background: 'light' })
  })

  it('the darkening slider changes only the darkening', async () => {
    const { last } = setup(withPicture)
    fireEvent.change(screen.getByRole('slider', { name: /darken/i }), { target: { value: '60' } })   // jsdom does not move a slider on arrow keys
    expect(last()).toEqual({ background: 'image', image_path: PATH, dim: 60 })
  })
})
