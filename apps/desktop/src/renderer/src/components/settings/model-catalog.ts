import type { LLMModelCatalogItem } from '@mika/sdk/contracts'
import { toDisplayError } from '@mika/sdk-ui'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useI18n } from '../../hooks/useI18n'
import { getElectronApi } from '../../lib/shell-api'

export type ModelCapability = 'vision' | 'tools' | 'decision'
export type ModelCatalogKind = 'chat' | 'embedding'

const REASONING_OR_HEAVY =
  /(?:^|[-_/:. ])(?:r1|o1|o3|o4|thinking|reasoner|reasoning|opus|ultra|pro|large|maverick)(?:$|[-_/:. ])/i
const SMALL_TIER = /(?:^|[-_/:. ])(?:mini|nano|lite|flash|haiku|small|tiny)(?:$|[-_/:. ])/i
const PARAMS_B = /(?:^|[-_/:. ])(\d+(?:\.\d+)?)b(?![a-z])/i
// `:batch` is OpenRouter's asynchronous Batch API tier; codex and guard models are tuned for code or safety labels.
const NOT_FOR_FRAMES = /(?::batch$|(?:^|[-_/:. ])(?:codex|guard|safeguard)(?:$|[-_/:. ]))/i
const MAX_DECISION_PARAMS_B = 14

/** The pre-filter answers four short scores per frame: it wants a small, fast image-input model, not a reasoning or flagship one. */
export function isDecisionModel(model: LLMModelCatalogItem): boolean {
  if (!model.supportsVision || model.outputModalities?.includes('image')) return false
  if (NOT_FOR_FRAMES.test(model.id)) return false
  const label = `${model.id} ${model.name}`
  if (REASONING_OR_HEAVY.test(label)) return false
  const params = Number(PARAMS_B.exec(label)?.[1])
  if (Number.isFinite(params)) return params <= MAX_DECISION_PARAMS_B
  // Local runtimes rarely put the size in the tag (`llava:latest`, `moondream:latest`): they run on the user's own hardware.
  return model.provider === 'ollama' || SMALL_TIER.test(label)
}

const CAPABILITY_LABEL = {
  vision: 'settings.modelPicker.capabilityVision',
  tools: 'settings.modelPicker.capabilityTools',
  decision: 'settings.modelPicker.capabilityDecision',
} as const

export function capabilityLabelKey(capability: ModelCapability | undefined) {
  return CAPABILITY_LABEL[capability ?? 'vision']
}

/** Whether the catalog says anything about the capability; for `decision` the signal is image input, not the derived size rule. */
export function catalogReportsCapability(models: LLMModelCatalogItem[], capability?: ModelCapability): boolean {
  const reported = capability === 'decision' ? 'vision' : capability
  return models.some((m) => hasCapability(m, reported))
}

export function hasCapability(model: LLMModelCatalogItem, capability?: ModelCapability): boolean {
  if (capability === 'decision') return isDecisionModel(model)
  if (capability === 'vision') return Boolean(model.supportsVision)
  if (capability === 'tools') return Boolean(model.supportsTools)
  return true
}

export function isEmbeddingModelChange(kind: ModelCatalogKind, modelId: string, currentValue: string): boolean {
  return kind === 'embedding' && modelId !== currentValue
}

export function formatContext(tokens?: number): string | null {
  if (!tokens) return null
  return tokens >= 1000 ? `${Math.round(tokens / 1000)}k` : String(tokens)
}

export function resolvePlaceholder(custom: string | undefined, fallback: string): string {
  return custom ?? fallback
}

export function useModelCatalog(
  provider: string | undefined,
  kind: 'chat' | 'embedding',
  fallbackModels: readonly LLMModelCatalogItem[] | undefined,
  apiKey?: string,
): {
  models: LLMModelCatalogItem[]
  loading: boolean
  error: string | null
  usingFallback: boolean
  reload: () => void
} {
  const { t } = useI18n()
  const [remote, setRemote] = useState<LLMModelCatalogItem[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const requestRef = useRef<{ provider: string | undefined; kind: string } | null>(null)

  const load = useCallback(async () => {
    if (!provider) return
    const request = { provider, kind }
    requestRef.current = request
    setLoading(true)
    setError(null)
    try {
      const res = await getElectronApi().runtime.getLlmModels({ provider, kind, apiKey })
      if (requestRef.current !== request) return
      setRemote(res.models ?? [])
      setError(res.error ?? null)
    } catch (e) {
      if (requestRef.current !== request) return
      setError(toDisplayError(e, t('settings.modelPicker.loadError')))
      setRemote([])
    } finally {
      if (requestRef.current === request) setLoading(false)
    }
  }, [provider, kind, apiKey, t])

  useEffect(() => {
    void load()
  }, [load])

  const usingFallback = remote.length === 0 && (fallbackModels?.length ?? 0) > 0
  const models = useMemo<LLMModelCatalogItem[]>(
    () => (usingFallback ? [...(fallbackModels ?? [])] : remote),
    [usingFallback, fallbackModels, remote],
  )

  return { models, loading, error, usingFallback, reload: () => void load() }
}
