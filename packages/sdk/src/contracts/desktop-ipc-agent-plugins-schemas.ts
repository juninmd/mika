import { z } from 'zod'
import { DESKTOP_INVOKE_CHANNELS } from './desktop-ipc-channels'
import { emptyPayloadSchema } from './desktop-ipc-core-schemas'

/** Erro de negócio (pacote inválido, prévia expirada): a tela mostra a mensagem. */
const failureSchema = z.object({ ok: z.literal(false), error: z.string() })
const doneSchema = z.union([z.object({ ok: z.literal(true) }), failureSchema])

/** Parte do pacote que a Mika deixou de fora, e por quê. O resto do plugin continua valendo. */
export const agentPluginIssueSchema = z.object({
  component: z.enum(['plugin', 'skill', 'mcp', 'hook']),
  item: z.string().nullable(),
  message: z.string(),
})

const optionalText = z.string().nullable()

/** Um pacote Agent Plugins (https://agent-plugins.org) já validado. */
export const agentPluginViewSchema = z.object({
  name: z.string(),
  title: z.string(),
  spec: z.enum(['1.0.0', '1.1.0']),
  version: optionalText,
  description: optionalText,
  author: optionalText,
  license: optionalText,
  homepage: optionalText,
  repository: optionalText,
  privacyPolicyUrl: optionalText,
  termsOfServiceUrl: optionalText,
  /** `data:` de um PNG do próprio pacote. */
  icon: optionalText,
  skills: z.array(z.object({ name: z.string(), description: z.string() })),
  servers: z.array(
    z.object({
      name: z.string(),
      /** Comando ou endereço que ela vai usar. */
      runs: z.string(),
      status: z.enum(['connected', 'error', 'stopped']).optional(),
      error: optionalText.optional(),
    }),
  ),
  hooks: z.array(z.object({ event: z.string(), runs: z.string() })),
  issues: z.array(agentPluginIssueSchema),
})

export const agentPluginsInspectRequestSchema = z.object({ source: z.string().min(1).max(1024) })
export const agentPluginsInspectResponseSchema = z.union([
  z.object({
    ok: z.literal(true),
    /** Vale para a última prévia: a instalação promove exatamente a cópia que a tela mostrou. */
    ticket: z.string(),
    source: z.string(),
    sha: optionalText,
    installed: z.boolean(),
    plugin: agentPluginViewSchema,
  }),
  failureSchema,
])

export const agentPluginsInstallRequestSchema = z.object({ ticket: z.string().min(1).max(64) })
export const agentPluginsInstallResponseSchema = z.union([
  z.object({ ok: z.literal(true), name: z.string(), issues: z.array(agentPluginIssueSchema) }),
  failureSchema,
])

export const installedAgentPluginSchema = z.object({
  name: z.string(),
  enabled: z.boolean(),
  source: z.string(),
  sha: optionalText,
  /** Última falha de hook desde que a Mika abriu ou o plugin mudou. */
  failure: z.object({ event: z.string(), error: z.string(), at: z.string() }).nullable(),
  /** Nulo quando a cópia instalada não abre mais; `error` diz por quê. */
  plugin: agentPluginViewSchema.nullable(),
  error: optionalText,
})
export const agentPluginsListResponseSchema = z.union([
  z.object({
    ok: z.literal(true),
    plugins: z.array(installedAgentPluginSchema),
    /** Com o MCP desligado os servidores do plugin não sobem; no modo offline os hooks não rodam. */
    mcpEnabled: z.boolean(),
    offlineMode: z.boolean(),
  }),
  failureSchema,
])

const nameSchema = z.string().min(1).max(64)
export const agentPluginsToggleRequestSchema = z.object({ name: nameSchema, enabled: z.boolean() })
export const agentPluginsRemoveRequestSchema = z.object({ name: nameSchema })

export type AgentPluginIssue = z.infer<typeof agentPluginIssueSchema>
export type AgentPluginView = z.infer<typeof agentPluginViewSchema>
export type InstalledAgentPlugin = z.infer<typeof installedAgentPluginSchema>
export type AgentPluginsInspectResponse = z.infer<typeof agentPluginsInspectResponseSchema>
export type AgentPluginsInstallResponse = z.infer<typeof agentPluginsInstallResponseSchema>
export type AgentPluginsListResponse = z.infer<typeof agentPluginsListResponseSchema>
export type AgentPluginsDoneResponse = z.infer<typeof doneSchema>

export const DESKTOP_AGENT_PLUGINS_ROUTES = {
  agentPluginsInspect: {
    channel: DESKTOP_INVOKE_CHANNELS.AgentPluginsInspect,
    namespace: 'runtime',
    requestSchema: agentPluginsInspectRequestSchema,
    responseSchema: agentPluginsInspectResponseSchema,
  },
  agentPluginsInstall: {
    channel: DESKTOP_INVOKE_CHANNELS.AgentPluginsInstall,
    namespace: 'runtime',
    requestSchema: agentPluginsInstallRequestSchema,
    responseSchema: agentPluginsInstallResponseSchema,
  },
  agentPluginsList: {
    channel: DESKTOP_INVOKE_CHANNELS.AgentPluginsList,
    namespace: 'runtime',
    requestSchema: emptyPayloadSchema,
    responseSchema: agentPluginsListResponseSchema,
  },
  agentPluginsToggle: {
    channel: DESKTOP_INVOKE_CHANNELS.AgentPluginsToggle,
    namespace: 'runtime',
    requestSchema: agentPluginsToggleRequestSchema,
    responseSchema: doneSchema,
  },
  agentPluginsRemove: {
    channel: DESKTOP_INVOKE_CHANNELS.AgentPluginsRemove,
    namespace: 'runtime',
    requestSchema: agentPluginsRemoveRequestSchema,
    responseSchema: doneSchema,
  },
} as const
