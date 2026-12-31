import { defineModule } from '@mika/sdk/contracts'

export const ChroniclesModule = defineModule({
  id: 'chronicles',
  title: 'chronicles',
  layer: 'product',
  source: 'apps/desktop/src/features/chronicles',
  rust: 'modules::features::chronicles',
  contract: [],
  deps: [],
  consumes: [],
  emits: [],
  config: [],
})
