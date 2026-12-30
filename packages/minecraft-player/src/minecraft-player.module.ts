import { defineModule } from '@mika/sdk/contracts'

export const MinecraftPlayerModule = defineModule({
  id: 'minecraft-player',
  title: 'minecraft-player',
  layer: 'product',
  // A program that the Rust side runs, not a library: nobody imports it.
  profile: 'adapter',
  source: 'packages/minecraft-player/src',
  contract: ['packages/minecraft-player/src/protocol.ts'],
  deps: [],
  consumes: [],
  emits: [],
  config: [],
})
