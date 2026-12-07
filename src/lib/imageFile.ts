// Getting a picture ready for upload as a slide background: check what it is, and shrink it if it is bigger than a
// projector can show. Storage accepts files up to MAX_UPLOAD_BYTES, so the shrinking keeps uploads small and fast.

export const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024        // what storage accepts
export const MAX_SOURCE_BYTES = 25 * 1024 * 1024       // the largest file we will even try to read and shrink
export const MAX_WIDTH = 1920
export const MAX_HEIGHT = 1080
const KEEP_AS_IS_BYTES = 2 * 1024 * 1024               // small enough files at a sensible size are uploaded untouched

export const IMAGE_EXTENSION: Record<string, 'jpg' | 'png' | 'webp'> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }

/** A plain-language reason the file cannot be used, or null when it can be tried. */
export function checkImageFile(file: { type: string; size: number }): string | null {
  if (!(ALLOWED_IMAGE_TYPES as readonly string[]).includes(file.type)) return 'Choose a JPG, PNG or WebP picture.'
  if (file.size === 0) return 'That file is empty.'
  if (file.size > MAX_SOURCE_BYTES) return 'That picture is too large. Choose one under 25 MB.'
  return null
}

/** Largest size that fits inside the box, keeping the shape. Never enlarges. */
export function fitWithin(width: number, height: number, maxWidth = MAX_WIDTH, maxHeight = MAX_HEIGHT) {
  const scale = Math.min(1, maxWidth / width, maxHeight / height)
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

function canvasToBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality))
}

/**
 * Returns the file to upload. Pictures within 1920 by 1080 and 2 MB go up untouched. Anything bigger is scaled down and
 * saved as JPEG (transparent areas become white). If the browser cannot decode the picture, it is uploaded as it is when
 * it is small enough, and refused when it is not.
 */
export async function prepareBackground(file: File): Promise<Blob> {
  const problem = checkImageFile(file)
  if (problem) throw new Error(problem)

  let bitmap: ImageBitmap | null = null
  try { bitmap = typeof createImageBitmap === 'function' ? await createImageBitmap(file) : null } catch { bitmap = null }
  if (!bitmap) {
    if (file.size <= MAX_UPLOAD_BYTES) return file
    throw new Error('That picture is too large and this browser cannot shrink it. Choose one under 5 MB.')
  }

  try {
    if (bitmap.width <= MAX_WIDTH && bitmap.height <= MAX_HEIGHT && file.size <= KEEP_AS_IS_BYTES) return file
    const { width, height } = fitWithin(bitmap.width, bitmap.height)
    const canvas = document.createElement('canvas')
    canvas.width = width; canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      if (file.size <= MAX_UPLOAD_BYTES) return file
      throw new Error('That picture is too large and this browser cannot shrink it. Choose one under 5 MB.')
    }
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, width, height)
    ctx.drawImage(bitmap, 0, 0, width, height)
    for (const quality of [0.85, 0.7, 0.55]) {
      const blob = await canvasToBlob(canvas, quality)
      if (blob && blob.size <= MAX_UPLOAD_BYTES) return blob
    }
    throw new Error('That picture is still too large after shrinking. Try a simpler one.')
  } finally {
    bitmap.close?.()
  }
}
