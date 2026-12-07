import { IMAGE_EXTENSION, MAX_UPLOAD_BYTES, checkImageFile } from '@/lib/imageFile'
import { supabase } from '@/lib/supabase'

export const BACKGROUND_BUCKET = 'slide-backgrounds'

/** The public address of an uploaded background. Slides store only the path, so this works on any deployment. */
export function backgroundUrl(path: string): string {
  return supabase.storage.from(BACKGROUND_BUCKET).getPublicUrl(path).data.publicUrl
}

/**
 * Uploads a picture into the signed-in presenter's own folder under a random name and returns its path. The database
 * only lets a presenter write inside their own folder, whatever this code does.
 */
export async function uploadBackground(file: Blob): Promise<string> {
  const problem = checkImageFile(file)
  if (problem) throw new Error(problem)
  if (file.size > MAX_UPLOAD_BYTES) throw new Error('That picture is over 5 MB.')
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) throw new Error('You are signed out. Sign in again.')

  const path = `${auth.user.id}/${crypto.randomUUID()}.${IMAGE_EXTENSION[file.type]}`
  const { error } = await supabase.storage.from(BACKGROUND_BUCKET).upload(path, file, {
    contentType: file.type, cacheControl: '31536000', upsert: false,
  })
  if (error) throw new Error(`Could not upload the picture: ${error.message}`)
  return path
}
