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
const radios = () => screen.getAllByRole('radio').map((r) => (r as HTMLInputElement).value)
const dimSlider = () => screen.queryByRole('slider', { name: /darken/i })

beforeEach(() => h.uploadBackground.mockReset().mockResolvedValue(NEW_PATH))

describe('choices', () => {
  it('offers Shine On first, then the three solid colours; no "Your image" until something is uploaded', () => {
    setup({ background: 'navy' })
    expect(radios()).toEqual(['shineon', 'navy', 'violet', 'light'])
    expect(screen.getByRole('radio', { name: /shine on/i })).toBeInTheDocument()
    expect(screen.getByText('Solid colour')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /upload an image/i })).toBeInTheDocument()
  })

  it('a slide with no background recorded shows Shine On as selected', () => {
    setup(undefined)
    expect(screen.getByRole('radio', { name: /shine on/i })).toBeChecked()
  })

  it('choosing a colour changes only the background', async () => {
    const { user, last } = setup({ background: 'shineon' })
    await user.click(screen.getByRole('radio', { name: 'Light' }))
    expect(last()).toEqual({ background: 'light' })
    expect(screen.getByRole('radio', { name: 'Light' })).toBeChecked()
  })

  it('can go back to Shine On from a colour', async () => {
    const { user, last } = setup({ background: 'violet' })
    await user.click(screen.getByRole('radio', { name: /shine on/i }))
    expect(last()).toEqual({ background: 'shineon' })
  })
})

describe('darkening', () => {
  it('is offered for the pictures, not for solid colours', () => {
    setup({ background: 'shineon' })
    expect(dimSlider()).toHaveValue('15')        // Shine On is already dark: a light default
  })

  it('is hidden for a solid colour', () => {
    setup({ background: 'navy' })
    expect(dimSlider()).not.toBeInTheDocument()
  })

  it('changes only the darkening', () => {
    const { last } = setup({ background: 'shineon' })
    fireEvent.change(dimSlider()!, { target: { value: '30' } })   // jsdom does not move a slider on arrow keys
    expect(last()).toEqual({ background: 'shineon', dim: 30 })
  })

  it('is not carried from one picture to another: each starts from its own default', async () => {
    const { user, last } = setup({ background: 'image', image_path: PATH, dim: 70 })
    await user.click(screen.getByRole('radio', { name: /shine on/i }))
    expect(last()).toEqual({ background: 'shineon', image_path: PATH })
    expect(dimSlider()).toHaveValue('15')
  })
})

describe('uploading', () => {
  it('uploads the chosen file, then switches the slide to it with the default darkening', async () => {
    const { user, last } = setup({ background: 'shineon' })
    const file = picture()
    await user.upload(chooser(), file)
    await waitFor(() => expect(last()).toEqual({ background: 'image', image_path: NEW_PATH, dim: 40 }))
    expect(h.uploadBackground).toHaveBeenCalledWith(file)
    expect(screen.getByRole('radio', { name: /your image/i })).toBeChecked()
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

describe('with an uploaded picture', () => {
  const withPicture: Design = { background: 'image', image_path: PATH, dim: 55 }

  it('shows the picture, a selected "Your image" option and its darkening', () => {
    setup(withPicture)
    expect(radios()).toEqual(['shineon', 'image', 'navy', 'violet', 'light'])
    expect(screen.getByRole('radio', { name: /your image/i })).toBeChecked()
    expect(screen.getByRole('img', { name: /uploaded background/i })).toHaveAttribute('src', `https://files.example/${PATH}`)
    expect(dimSlider()).toHaveValue('55')
    expect(screen.queryByRole('button', { name: /upload an image/i })).not.toBeInTheDocument()
  })

  it('keeps the picture when switching to a colour, and can switch back', async () => {
    const { user, last } = setup(withPicture)
    await user.click(screen.getByRole('radio', { name: 'Violet' }))
    expect(last()).toEqual({ background: 'violet', image_path: PATH })
    expect(screen.getByRole('radio', { name: /your image/i })).toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: /your image/i }))
    expect(last()).toEqual({ background: 'image', image_path: PATH })
    expect(dimSlider()).toHaveValue('40')
  })

  it('Replace uploads a new picture and keeps the chosen darkening', async () => {
    const { user, last } = setup(withPicture)
    await user.upload(chooser(), picture())
    await waitFor(() => expect(last()).toEqual({ background: 'image', image_path: NEW_PATH, dim: 55 }))
  })

  it('Remove drops the picture and returns to Shine On', async () => {
    const { user, last } = setup(withPicture)
    await user.click(screen.getByRole('button', { name: /remove image/i }))
    expect(last()).toEqual({ background: 'shineon' })
    expect(screen.queryByRole('radio', { name: /your image/i })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /upload an image/i })).toBeInTheDocument()
  })

  it('Remove keeps a colour that was already chosen', async () => {
    const { user, last } = setup({ background: 'light', image_path: PATH, dim: 10 })
    await user.click(screen.getByRole('button', { name: /remove image/i }))
    expect(last()).toEqual({ background: 'light' })
  })
})
