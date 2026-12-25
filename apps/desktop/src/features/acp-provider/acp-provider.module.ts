import { defineModule } from '@mika/sdk/contracts'

export const AcpProviderModule = defineModule({
  id: 'acp-provider',
  title: 'acp-provider',
  layer: 'product',
  source: 'apps/desktop/src/features/acp-provider',
  rust: 'modules::features::acp_provider',
  contract: [],
  deps: [],
  consumes: [],
  emits: [],
  config: ['llm.acpAgentId', 'llm.acpModel'],
})
