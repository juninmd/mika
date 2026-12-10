import { z } from 'zod'
import { DESKTOP_INVOKE_CHANNELS } from './desktop-ipc-channels'
import { emptyPayloadSchema } from './desktop-ipc-core-schemas'

/** Origem de uma skill: pasta do usuário (`<app_data>/skills`) ou prompt de um servidor MCP. */
export const skillSourceSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('local') }),
  z.object({ kind: z.literal('mcp'), server: z.string() }),
])

export const skillEntrySchema = z.object({
  /** O que a tool `skill` recebe: o nome da pasta ou `mcp:<servidor>/<prompt>`. */
  id: z.string(),
  name: z.string(),
  description: z.string(),
  source: skillSourceSchema,
  /** Por que a Mika não usa esta skill (SKILL.md inválido). */
  error: z.string().nullable(),
})

export const skillsListResponseSchema = z.object({
  dir: z.string(),
  skills: z.array(skillEntrySchema),
})

export const skillsOpenDirResponseSchema = z.object({ ok: z.literal(true), path: z.string() })

export type SkillEntry = z.infer<typeof skillEntrySchema>
export type SkillsListResponse = z.infer<typeof skillsListResponseSchema>
export type SkillsOpenDirResponse = z.infer<typeof skillsOpenDirResponseSchema>

export const DESKTOP_SKILLS_ROUTES = {
  skillsList: {
    channel: DESKTOP_INVOKE_CHANNELS.SkillsList,
    namespace: 'runtime',
    requestSchema: emptyPayloadSchema,
    responseSchema: skillsListResponseSchema,
  },
  skillsOpenDir: {
    channel: DESKTOP_INVOKE_CHANNELS.SkillsOpenDir,
    namespace: 'runtime',
    requestSchema: emptyPayloadSchema,
    responseSchema: skillsOpenDirResponseSchema,
  },
} as const
