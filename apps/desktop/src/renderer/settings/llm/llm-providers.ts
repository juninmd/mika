import type { Translate } from '../../src/hooks/useI18n'

export const PROVIDERS = [
  { id: 'google', label: 'Google AI', desc: 'Gemini 3.5 Flash-Lite · 3.8 Flash' },
  { id: 'openrouter', label: 'OpenRouter', desc: 'Catálogo universal' },
  { id: 'ollama', label: 'Ollama', desc: 'Modelos locais' },
  { id: 'openaiCompatible', label: 'OpenAI Compatible', desc: 'LiteLLM, NVIDIA, proxies' },
  { id: 'unsloth', label: 'Unsloth', desc: 'GGUF locais via API OpenAI' },
  { id: 'acp', label: 'ACP', desc: 'OpenCode, Gemini CLI e outros, com a assinatura deles' },
] as const

/** Ollama e Unsloth rodam na máquina do usuário e levam o sufixo; os demais são serviços remotos. */
export function providerDisplayLabel(id: string, label: string, t: Translate): string {
  if (id === 'acp') return t('settings.vision.field.provider.option.acp')
  return id === 'ollama' || id === 'unsloth' ? `${label} (${t('settings.llm.provider.localSuffix')})` : label
}
export type LlmConnectionProps = {
  provider: string
  googleModel: string
  openrouterModel: string
  ollamaModel: string
  openaiCompatibleModel: string
  unslothModel: string
  acpModel: string
  temperature: number
  topP: number
  maxTokens: number
  historyLimit: number
  historyContextShare?: number
  maxToolSteps: number
  contextWindow: number
  enableMonologue: boolean
  lazyTools: boolean
  enableSummarization: boolean
  matchUserLanguage: boolean
  enableThinking: boolean
  thinkingMaxTokens: number
  systemPrompt: string
  onSave: (path: string, value: unknown) => Promise<void>
}
