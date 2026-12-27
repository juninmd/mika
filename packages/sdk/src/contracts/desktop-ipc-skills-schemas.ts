import { z } from 'zod'
import { DESKTOP_INVOKE_CHANNELS } from './desktop-ipc-channels'
import { emptyPayloadSchema } from './desktop-ipc-core-schemas'

/** Origem de uma skill: pasta da Mika (`<app_data>/skills`), a pasta compartilhada `~/.agents/skills`, um Agent Plugin ligado ou prompt MCP. */
export const skillSourceSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('local') }),
  z.object({ kind: z.literal('shared') }),
  z.object({ kind: z.literal('plugin'), plugin: z.string() }),
  z.object({ kind: z.literal('mcp'), server: z.string() }),
])

export const skillEntrySchema = z.object({
  /** O que a tool `skill` recebe: o nome da pasta, `plugin:<plugin>/<skill>` ou `mcp:<servidor>/<prompt>`. */
  id: z.string(),
  name: z.string(),
  description: z.string(),
  source: skillSourceSchema,
  /** Por que a Mika não usa esta skill (SKILL.md inválido). */
  error: z.string().nullable(),
})

export const skillsListResponseSchema = z.object({
  dir: z.string(),
  /** `~/.agents/skills`, lida e nunca escrita pela Mika; nula quando a pasta pessoal não resolve. */
  sharedDir: z.string().nullable(),
  skills: z.array(skillEntrySchema),
})

export const skillsOpenDirResponseSchema = z.object({ ok: z.literal(true), path: z.string() })

/** Skill que a Mika propôs depois de uma correção do usuário; só é gravada com o clique em Salvar. */
export const skillSuggestionSchema = z.object({
  name: z.string(),
  description: z.string(),
  instructions: z.string(),
  /** `true`: reescreve a skill local de mesmo nome. */
  update: z.boolean(),
})

export const skillsLearnRequestSchema = z.object({ action: z.enum(['pending', 'save', 'dismiss']) })
export const skillsLearnResponseSchema = z.union([
  z.object({ suggestion: skillSuggestionSchema.nullable() }),
  z.object({ ok: z.literal(true), name: z.string().optional() }),
])

export type SkillSuggestion = z.infer<typeof skillSuggestionSchema>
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
  skillsLearn: {
    channel: DESKTOP_INVOKE_CHANNELS.SkillsLearn,
    namespace: 'runtime',
    requestSchema: skillsLearnRequestSchema,
    responseSchema: skillsLearnResponseSchema,
  },
} as const
