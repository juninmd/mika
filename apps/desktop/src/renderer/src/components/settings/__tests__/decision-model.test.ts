import type { LLMModelCatalogItem } from '@mika/sdk/contracts'
import { describe, expect, it } from 'vitest'
import { catalogReportsCapability, hasCapability, isDecisionModel } from '../model-catalog'

const model = (
  id: string,
  supportsVision = true,
  provider: LLMModelCatalogItem['provider'] = 'openrouter',
): LLMModelCatalogItem => ({
  id,
  name: id,
  provider,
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

  it.each(['llava:latest', 'moondream:latest', 'bakllava:latest'])(
    'keeps the local %s, whose tag carries no size',
    (id) => {
      expect(isDecisionModel(model(id, true, 'ollama'))).toBe(true)
    },
  )

  it.each(['anthropic/claude-haiku-5.5:batch', 'openai/gpt-5.4-mini:batch'])(
    'drops the batch variant %s, OpenRouter answers it asynchronously and a frame needs a verdict now',
    (id) => {
      expect(isDecisionModel(model(id))).toBe(false)
    },
  )

  it.each(['openai/gpt-5.1-codex-mini', 'meta-llama/llama-guard-4-12b'])(
    'drops %s, tuned for code or safety labels instead of reading a screen',
    (id) => {
      expect(isDecisionModel(model(id))).toBe(false)
    },
  )

  it('drops an image-generation model, it paints images instead of answering the four scores', () => {
    const painter = { ...model('google/gemini-nano-banana-3'), outputModalities: ['image', 'text'] }
    expect(isDecisionModel(painter)).toBe(false)
  })

  it('keeps a size-less cloud model out unless it is in a small tier', () => {
    expect(isDecisionModel(model('openai/gpt-4o'))).toBe(false)
  })
})

describe('catalogReportsCapability', () => {
  it('still reports the capability when every vision model is filtered out as too big, so the filter stays on', () => {
    const catalog = [model('meta-llama/llama-3.2-90b-vision-instruct'), model('text-only', false)]
    expect(catalogReportsCapability(catalog, 'decision')).toBe(true)
    expect(catalog.filter((m) => hasCapability(m, 'decision'))).toHaveLength(0)
  })

  it('says nothing is reported when no model reads images', () => {
    expect(catalogReportsCapability([model('text-only', false)], 'decision')).toBe(false)
  })
})
