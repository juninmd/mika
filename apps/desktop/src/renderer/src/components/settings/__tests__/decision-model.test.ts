import type { LLMModelCatalogItem } from '@mika/sdk/contracts'
import { describe, expect, it } from 'vitest'
import { catalogReportsCapability, hasCapability, isDecisionModel } from '../model-catalog'

const model = (id: string, declared: Partial<LLMModelCatalogItem> = {}): LLMModelCatalogItem => ({
  id,
  name: id,
  provider: 'openrouter',
  source: 'remote',
  supportsVision: true,
  supportsJson: true,
  answersWithoutThinking: true,
  outputModalities: ['text'],
  ...declared,
})

describe('isDecisionModel', () => {
  // Names the old rule rejected (`pro`, `large`, `70b`, no size at all): what they declare is enough.
  it.each(['deepseek/deepseek-v4.1-flash', 'xiaomi/mimo-v2.6-pro', 'acme/large-70b', 'acme/brand-new'])(
    'keeps %s because of what it declares, whatever it is called',
    (id) => {
      expect(isDecisionModel(model(id))).toBe(true)
    },
  )

  it.each([
    ['cannot read the frame', { supportsVision: false }],
    ['paints images instead of answering the four scores', { outputModalities: ['image', 'text'] }],
    ['does not answer in JSON', { supportsJson: false }],
    ['is forced to think before the verdict, so the frame is stale', { answersWithoutThinking: false }],
  ])('drops a model that %s', (_why, declared) => {
    expect(isDecisionModel(model('acme/nano-flash-lite', declared))).toBe(false)
  })

  it('keeps a local vision model: Ollama says nothing about JSON or thinking, and silence is not a refusal', () => {
    const local = model('llava:latest', {
      provider: 'ollama',
      supportsJson: undefined,
      answersWithoutThinking: undefined,
      outputModalities: undefined,
    })
    expect(isDecisionModel(local)).toBe(true)
  })
})

describe('catalogReportsCapability', () => {
  it('still reports the capability when every vision model is unfit to decide, so the filter stays on', () => {
    const catalog = [model('a/thinker', { answersWithoutThinking: false }), model('a/text', { supportsVision: false })]
    expect(catalogReportsCapability(catalog, 'decision')).toBe(true)
    expect(catalog.filter((m) => hasCapability(m, 'decision'))).toHaveLength(0)
  })

  it('says nothing is reported when no model reads images', () => {
    expect(catalogReportsCapability([model('text-only', { supportsVision: false })], 'decision')).toBe(false)
  })
})
