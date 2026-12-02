import { z } from 'zod'

export const pinSchema = z
  .string()
  .trim()
  .regex(/^[1-9][0-9]{5}$/, 'Enter the 6-digit PIN shown on the screen')

export const displayNameSchema = z
  .string()
  .trim()
  .max(40, 'Keep your name under 40 characters')
  .optional()

export const credentialsSchema = z.object({
  email: z.email('Enter a valid email address'),
  password: z.string().min(8, 'Use at least 8 characters'),
})
export type Credentials = z.infer<typeof credentialsSchema>

export const joinSchema = z.object({ pin: pinSchema, name: displayNameSchema })
export type JoinInput = z.infer<typeof joinSchema>
