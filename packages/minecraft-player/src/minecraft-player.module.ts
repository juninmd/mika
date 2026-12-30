import { defineModule } from '@mika/sdk/contracts'

export const MinecraftPlayerModule = defineModule({
  id: 'minecraft-player',
  title: 'minecraft-player',
  layer: 'product',
  source: 'packages/minecraft-player/src',
  contract: ['packages/minecraft-player/src/protocol.ts'],
  deps: [],
  consumes: [],
  emits: [],
  config: [],
})
