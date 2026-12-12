import type { LLMModelCatalogItem } from '@mika/sdk/contracts'
import { describe, expect, it } from 'vitest'
import { hasCapability, isDecisionModel } from '../model-catalog'

const model = (id: string, supportsVision = true): LLMModelCatalogItem => ({
  id,
  name: id,
  provider: 'openrouter',
  source: 'remote',
  supportsVision,
})

describe('isDecisionModel', () => {
  it.each([
    'google/gemini-2.5-flash-lite',
    'openai/gpt-5-nano',
    'liquid/lfm2-vl-3b',
    'qwen/qwen2.5-vl-7b-instruct',
    'meta-llama/llama-3.2-11b-vision-instruct',
  ])('keeps the small image-input model %s', (id) => {
    expect(isDecisionModel(model(id))).toBe(true)
  })

  it.each([
    'anthropic/claude-opus-4.1',
    'openai/o3',
    'deepseek/deepseek-r1',
    'meta-llama/llama-3.2-90b-vision-instruct',
    'google/gemini-2.5-pro',
    'meta-llama/llama-4-maverick',
  ])('drops the heavy or reasoning model %s', (id) => {
    expect(isDecisionModel(model(id))).toBe(false)
  })

  it('drops a small model that cannot read images, the pre-filter sends frames', () => {
    expect(isDecisionModel(model('openai/gpt-5-nano', false))).toBe(false)
    expect(hasCapability(model('openai/gpt-5-nano', false), 'decision')).toBe(false)
  })
})
