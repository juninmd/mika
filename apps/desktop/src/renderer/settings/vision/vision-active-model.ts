import { configStr } from '../../src/components/settings/settings-utils'

const CHAT_MODEL_PATH: Record<string, string> = {
  google: 'llm.googleModel',
  openrouter: 'llm.openrouterModel',
  ollama: 'llm.ollamaModel',
  openaiCompatible: 'llm.openaiCompatibleModel',
  unsloth: 'llm.unslothModel',
  acp: 'llm.acpModel',
}

/** Model the vision call really uses: `vision.model`, else the chat model of the effective provider. */
export function activeVisionModel(
  config: Record<string, unknown>,
  provider: string,
  chatProvider: string,
  model: string,
): string {
  if (model) return model
  const effective = provider === 'default' ? chatProvider : provider
  return configStr(config, CHAT_MODEL_PATH[effective] ?? 'llm.model')
}
