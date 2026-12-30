import { defineModule } from '@mika/sdk/contracts'

export const MinecraftModule = defineModule({
  id: 'minecraft',
  title: 'minecraft',
  layer: 'product',
  source: 'apps/desktop/src/features/minecraft',
  rust: 'modules::features::minecraft',
  contract: [],
  deps: [],
  consumes: [],
  emits: [],
  config: [],
})
