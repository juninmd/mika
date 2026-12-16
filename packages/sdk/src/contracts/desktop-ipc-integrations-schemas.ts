import { z } from 'zod'
import { DESKTOP_INVOKE_CHANNELS } from './desktop-ipc-channels'

/** Tema lido de `<app_data>/themes/<id>.json`. Com `error`, `colors` vem vazio e o tema não é usado. */
export const userThemeSchema = z.object({
  id: z.string(),
  name: z.string(),
  scheme: z.enum(['dark', 'light']),
  colors: z.record(z.string(), z.string()),
  error: z.string().nullable(),
})

export const userThemesRequestSchema = z.object({ action: z.enum(['list', 'open-dir']) })
export const userThemesListResponseSchema = z.object({ dir: z.string(), themes: z.array(userThemeSchema) })

export type UserTheme = z.infer<typeof userThemeSchema>
export type UserThemesListResponse = z.infer<typeof userThemesListResponseSchema>

export const DESKTOP_INTEGRATIONS_ROUTES = {
  userThemes: {
    channel: DESKTOP_INVOKE_CHANNELS.UserThemes,
    namespace: 'runtime',
    requestSchema: userThemesRequestSchema,
    responseSchema: z.union([userThemesListResponseSchema, z.object({ ok: z.literal(true), path: z.string() })]),
  },
} as const
