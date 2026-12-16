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

const normalizedRectSchema = z.object({
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  w: z.number().gt(0).max(1),
  h: z.number().gt(0).max(1),
})

/** Pergunta sobre a tela: recorte opcional e tarjas, em coordenadas 0..1 do quadro inteiro. */
export const screenAskRequestSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('capture') }),
  z.object({ action: z.literal('cancel') }),
  z.object({
    action: z.literal('ask'),
    question: z.string().trim().min(1).max(500),
    crop: normalizedRectSchema.nullable(),
    redactions: z.array(normalizedRectSchema).max(24),
  }),
])
export const screenAskCaptureSchema = z.object({ preview: z.string(), width: z.number(), height: z.number() })

export type NormalizedRect = z.infer<typeof normalizedRectSchema>
export type ScreenAskCapture = z.infer<typeof screenAskCaptureSchema>
export type UserTheme = z.infer<typeof userThemeSchema>
export type UserThemesListResponse = z.infer<typeof userThemesListResponseSchema>

export const DESKTOP_INTEGRATIONS_ROUTES = {
  userThemes: {
    channel: DESKTOP_INVOKE_CHANNELS.UserThemes,
    namespace: 'runtime',
    requestSchema: userThemesRequestSchema,
    responseSchema: z.union([userThemesListResponseSchema, z.object({ ok: z.literal(true), path: z.string() })]),
  },
  screenAsk: {
    channel: DESKTOP_INVOKE_CHANNELS.ScreenAsk,
    namespace: 'runtime',
    requestSchema: screenAskRequestSchema,
    responseSchema: z.union([
      screenAskCaptureSchema,
      z.object({ answer: z.string() }),
      z.object({ ok: z.literal(true) }),
    ]),
  },
} as const
