import { z } from 'zod'
import { DESKTOP_INVOKE_CHANNELS } from './desktop-ipc-channels'

/** What `modules/features/selfie/studio.rs` asks the main window for; the names are the ones of its tool. */
const selfieRequestSchema = z.object({ id: z.string(), scene: z.string(), pose: z.string(), mood: z.string() })

/** Mirrored by `Op` in `modules/features/selfie/channel.rs`. `look`: the pixels behind a `mika-selfie:` address. */
const selfieOpSchema = z.discriminatedUnion('op', [
  z.object({ op: z.literal('deliver'), id: z.string(), photo: z.string().startsWith('data:image/') }),
  z.object({ op: z.literal('fail'), id: z.string(), error: z.string() }),
  z.object({ op: z.literal('look'), address: z.string().max(80) }),
])

const selfieAnswerSchema = z.union([
  /** `false`: nobody was waiting for that photo any more. */
  z.object({ ok: z.boolean() }),
  /** `null`: the photo is gone (an old one makes room, and clearing the data takes them all). */
  z.object({ photo: z.string().startsWith('data:image/').nullable() }),
])

export type SelfieRequest = z.infer<typeof selfieRequestSchema>
export type SelfieOp = z.infer<typeof selfieOpSchema>

export const DESKTOP_SELFIE_ROUTES = {
  selfie: {
    channel: DESKTOP_INVOKE_CHANNELS.Selfie,
    namespace: 'runtime',
    requestSchema: selfieOpSchema,
    responseSchema: selfieAnswerSchema,
  },
} as const
