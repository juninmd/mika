import { defineModule } from '@mika/sdk/contracts'

export const TopicNotesModule = defineModule({
  id: 'topic-notes',
  title: 'topic-notes',
  layer: 'product',
  source: 'apps/desktop/src/features/topic-notes',
  rust: 'modules::features::topic_notes',
  contract: [],
  deps: [],
  consumes: [],
  emits: [],
  config: [],
})
