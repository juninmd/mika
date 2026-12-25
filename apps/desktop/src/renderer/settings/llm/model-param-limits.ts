import type { LlmModelProfile } from '../../../shared/electron-api-system-types'

/** `llm.maxTokens` schema max (config/schemas/llm.rs): the save rejects anything above it. */
const SCHEMA_MAX_OUTPUT = 32768
const UNKNOWN_THINKING_BUDGET = 100000
/** Só Google e OpenRouter recebem orçamento de raciocínio; Ollama/llama.cpp só ligam ou desligam. */
const THINKING_BUDGET_PROVIDERS = new Set(['google', 'openrouter'])

export type ModelParamLimits = {
  showTopP: boolean
  showThinking: boolean
  showThinkingBudget: boolean
  thinkingBudgetMax: number
  maxTokensMax: number
  contextMax: number | undefined
  contextEditable: boolean
}

/** Mesmas regras de `provider_params.rs`: `false` do perfil esconde, `null` (não informado) mantém. */
export function modelParamLimits(provider: string, profile: LlmModelProfile): ModelParamLimits {
  return {
    showTopP: profile.topP !== false,
    showThinking: profile.reasoning !== false,
    showThinkingBudget:
      profile.reasoning === true && profile.thinkingBudget !== false && THINKING_BUDGET_PROVIDERS.has(provider),
    thinkingBudgetMax: profile.thinkingBudgetMax ?? UNKNOWN_THINKING_BUDGET,
    maxTokensMax: Math.min(profile.maxOutputTokens ?? SCHEMA_MAX_OUTPUT, SCHEMA_MAX_OUTPUT),
    contextMax: profile.contextWindow ?? undefined,
    contextEditable: provider === 'ollama',
  }
}
