import type { LLMProviderId } from '../../llm/llm-catalog-data'
import type { SettingsFieldOption } from '../config-ui'
import type { ToolErrorCode } from './tool-error-code'

export const EMBEDDING_TASK_TYPE_OPTIONS: SettingsFieldOption[] = [
  { label: 'Semantic Similarity', value: 'SEMANTIC_SIMILARITY' },
  { label: 'Classification', value: 'CLASSIFICATION' },
  { label: 'Clustering', value: 'CLUSTERING' },
  { label: 'Retrieval Document', value: 'RETRIEVAL_DOCUMENT' },
  { label: 'Retrieval Query', value: 'RETRIEVAL_QUERY' },
  { label: 'Question Answering', value: 'QUESTION_ANSWERING' },
  { label: 'Fact Verification', value: 'FACT_VERIFICATION' },
  { label: 'Code Retrieval Query', value: 'CODE_RETRIEVAL_QUERY' },
]

export interface UsageMetadata {
  promptTokens: number
  completionTokens: number
  totalTokens: number
  costUsd?: number

  cachedPromptTokens?: number

  contextWindow?: number
}

export interface TokenUsageStats {
  totalTokens: number
  totalPromptTokens: number
  totalCompletionTokens: number

  totalCachedPromptTokens?: number
  /** Prompt tokens of the turns whose provider reports its cache; the share is over these. */
  cacheKnownPromptTokens?: number
  totalCostUsd: number

  unknownCostTurns?: number
  totalInteractions: number
  firstUsedAt: number
  lastUsedAt: number

  byRole?: TokenUsageRoleRow[]

  /** When the public price list in use was made (epoch ms). */
  pricesListedAt?: number
}

export interface TokenUsageRoleRow {
  surface: string
  provider: string
  model: string
  totalTokens: number
  totalCostUsd: number
  unknownCostTurns: number
  interactions: number

  avgLatencyMs: number | null
  cachedPromptTokens: number
  cacheKnownPromptTokens: number
  lastUsedAt: number
}

export const CHAT_ATTACHMENT_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'] as const
export type ChatAttachmentMimeType = (typeof CHAT_ATTACHMENT_MIME_TYPES)[number]

export interface ChatImageAttachment {
  type: 'image'
  mimeType: ChatAttachmentMimeType
  data: string
}

/** A picked or dropped file has a `path`; a pasted one has only its base64 `data`. */
export interface ChatPdfAttachment {
  type: 'pdf'
  name: string
  path?: string
  data?: string
}

export type ChatAttachment = ChatImageAttachment | ChatPdfAttachment

/** Bounded thumbnail persisted with the user message: `data:image/<type>;base64,<...>` (<= 100 KB). */
export interface ChatAttachmentPreview {
  mimeType: ChatAttachmentMimeType
  preview: string
}

export type ChatMessageSource = 'voice' | 'text'

/** Regions with crisis resources in the chat card; must match `brain/crisis.rs::region` and the `chat.crisis.region.*` keys. */
export const CRISIS_REGIONS = ['br', 'us', 'eu', 'jp', 'cn', 'kr', 'ru'] as const
export type CrisisRegion = (typeof CRISIS_REGIONS)[number]

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant' | 'system' | 'tool'
  content: string
  timestamp: number
  attachments?: ChatAttachment[]
  /** Thumbnails persisted alongside the user message so History shows the images after a restart. */
  attachmentPreviews?: ChatAttachmentPreview[]
  toolCallId?: string
  toolName?: string
  usage?: UsageMetadata

  toolCalls?: Array<{ toolCallId: string; toolName: string; input: unknown }>

  /** How the user's message came in: spoken or typed. */
  source?: ChatMessageSource
}

export interface ToolResult<T = unknown> {
  success: boolean
  data?: T
  error?: string

  errorCode?: ToolErrorCode
}

export interface ConfigChangeEvent {
  path: string
  value: unknown
  previousValue?: unknown
  source: 'runtime' | 'desktop-shell' | 'renderer' | 'system'
  timestamp: number

  accepted?: boolean

  rejectedReason?: string
}

export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue }

export interface ScoredVector {
  index: number
  id: string
  score: number
}

export interface ScreenSource {
  id: string
  name: string
  thumbnailDataUrl?: string
}

export type LLMModelProvider = LLMProviderId

export interface LLMModelCatalogItem {
  id: string
  name: string
  provider: LLMModelProvider
  source: 'static' | 'remote'
  vendor?: string
  description?: string
  contextWindow?: number
  promptPrice?: string
  completionPrice?: string
  inputCacheReadPrice?: string
  supportsTools?: boolean
  supportsVision?: boolean
  /** Can reason before answering; absent when the provider does not say. */
  supportsReasoning?: boolean
  /** Declared by the provider; absent when it does not say (local runtimes). */
  supportsJson?: boolean
  /** Reasoning can be switched off, or drops to `minimal`; absent when the provider does not say. */
  answersWithoutThinking?: boolean
  supportsImageGeneration?: boolean
  isFree?: boolean
  knowledgeCutoff?: string
  created?: number
  ended?: number
  maxCompletionTokens?: number
  inputModalities?: string[]
  outputModalities?: string[]
}
