import { defineModule } from '@mika/sdk/contracts'

export const SdkUiModule = defineModule({
  id: 'sdk-ui',
  title: 'SDK de interface',
  layer: 'product',
  source: 'packages/sdk-ui/src',
  contract: ['packages/sdk-ui/src/index.tsx', 'packages/sdk-ui/src/settings.ts'],
  deps: [],
  consumes: [],
  emits: [],
  config: [],
  frozen: { at: '2026-12-06', hash: 'c757fd3a31ab234c' },
})
