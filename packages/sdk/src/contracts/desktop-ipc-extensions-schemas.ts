import { z } from 'zod'
import { DESKTOP_INVOKE_CHANNELS } from './desktop-ipc-channels'
import { emptyPayloadSchema } from './desktop-ipc-core-schemas'

/** Erro de negócio (repo sem manifesto, checksum que não confere): a tela mostra a mensagem. */
const failureSchema = z.object({ ok: z.literal(false), error: z.string() })

export const extensionContributionSchema = z.object({
  id: z.string(),
  type: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  permissions: z.array(z.string()),
  /** Só `mcp-server` nesta versão; os outros tipos aparecem como "ainda não suportado". */
  installable: z.boolean(),
  commandLine: z.string().nullable(),
  url: z.string().nullable(),
  secrets: z.array(z.string()),
})

export const extensionManifestViewSchema = z.object({
  id: z.string(),
  name: z.string(),
  version: z.string(),
  description: z.string().nullable(),
  author: z.string(),
  license: z.string(),
  permissions: z.array(z.string()),
  contributions: z.array(extensionContributionSchema),
  /** O manifesto traz sha256 dos arquivos e a instalação confere cada um. */
  verified: z.boolean(),
})

export const extensionsInspectRequestSchema = z.object({ source: z.string().min(1).max(512) })
export const extensionsInspectResponseSchema = z.union([
  z.object({ ok: z.literal(true), source: z.string(), sha: z.string(), manifest: extensionManifestViewSchema }),
  failureSchema,
])

export const extensionsInstallRequestSchema = z.object({
  source: z.string().min(1).max(512),
  /** O commit que a tela mostrou: a instalação baixa exatamente ele. */
  sha: z.string().regex(/^[0-9a-f]{40}$/i),
  contributions: z.array(z.string()).min(1).max(64),
})
export const extensionsInstallResponseSchema = z.union([
  z.object({ ok: z.literal(true), id: z.string(), servers: z.array(z.string()) }),
  failureSchema,
])

export const installedExtensionSchema = z.object({
  id: z.string(),
  name: z.string(),
  version: z.string(),
  description: z.string().nullable(),
  source: z.string(),
  sha: z.string(),
  servers: z.array(z.string()),
  installedAt: z.string(),
})
export const extensionsListResponseSchema = z.object({ dir: z.string(), extensions: z.array(installedExtensionSchema) })

export const extensionsRemoveRequestSchema = z.object({ id: z.string().min(1).max(64) })
export const extensionsRemoveResponseSchema = z.union([z.object({ ok: z.literal(true) }), failureSchema])

export type ExtensionContribution = z.infer<typeof extensionContributionSchema>
export type ExtensionsInspectResponse = z.infer<typeof extensionsInspectResponseSchema>
export type ExtensionsInstallResponse = z.infer<typeof extensionsInstallResponseSchema>
export type InstalledExtension = z.infer<typeof installedExtensionSchema>
export type ExtensionsListResponse = z.infer<typeof extensionsListResponseSchema>
export type ExtensionsRemoveResponse = z.infer<typeof extensionsRemoveResponseSchema>

export const DESKTOP_EXTENSIONS_ROUTES = {
  extensionsInspect: {
    channel: DESKTOP_INVOKE_CHANNELS.ExtensionsInspect,
    namespace: 'runtime',
    requestSchema: extensionsInspectRequestSchema,
    responseSchema: extensionsInspectResponseSchema,
  },
  extensionsInstall: {
    channel: DESKTOP_INVOKE_CHANNELS.ExtensionsInstall,
    namespace: 'runtime',
    requestSchema: extensionsInstallRequestSchema,
    responseSchema: extensionsInstallResponseSchema,
  },
  extensionsList: {
    channel: DESKTOP_INVOKE_CHANNELS.ExtensionsList,
    namespace: 'runtime',
    requestSchema: emptyPayloadSchema,
    responseSchema: extensionsListResponseSchema,
  },
  extensionsRemove: {
    channel: DESKTOP_INVOKE_CHANNELS.ExtensionsRemove,
    namespace: 'runtime',
    requestSchema: extensionsRemoveRequestSchema,
    responseSchema: extensionsRemoveResponseSchema,
  },
} as const
