import { BentoGrid, GlassSection, PageHero, StatusPill } from '@mika/sdk-ui/settings'
import { Radar, ScanEye } from 'lucide-react'
import { OpenRouterModelPanel } from '../../../settings/llm/openrouter-model-panel'
import { DecisionProviderCard } from '../../../settings/vision/decision-provider-card'
import { TextOnlyModelNotice } from '../../../settings/vision/text-only-model-notice'
import { VisionDecisionCard } from '../../../settings/vision/vision-decision-card'
import { useI18n } from '../../hooks/useI18n'
import { configBool, configNum, configStr } from './settings-utils'

const LLAMA_SERVER_MODEL = 'd1-2B'

/** Model the pre-filter really asks: the chosen one for Ollama/OpenRouter, the bundled d1-2B for llama-server. */
function activeDecisionModel(config: Record<string, unknown>, provider: string): string {
  if (provider === 'openrouter') return configStr(config, 'vision.decisionOpenrouterModel')
  if (provider === 'ollama') return configStr(config, 'vision.decisionModel')
  return LLAMA_SERVER_MODEL
}

/** Own tab for the decision-model pre-filter (`vision::decision`); it gates the Vision tab's LLM. */
export function DecisionPanel({
  config,
  onSave,
}: {
  config: Record<string, unknown>
  onSave: (path: string, value: unknown) => Promise<void>
}) {
  const { t } = useI18n()
  const enabled = configBool(config, 'vision.decisionEnabled')
  const visionEnabled = configBool(config, 'vision.enabled')
  const provider = configStr(config, 'vision.decisionProvider', 'llamaServer')
  const openrouterModel = configStr(config, 'vision.decisionOpenrouterModel')
  const activeModel = activeDecisionModel(config, provider)
  return (
    <div className="space-y-6">
      <PageHero
        icon={ScanEye}
        title={t('settings.decision.panel.title')}
        description={t('settings.decision.panel.description')}
        pills={
          <>
            <StatusPill
              variant={enabled ? 'ok' : 'neutral'}
              label={t(enabled ? 'settings.decision.hero.on' : 'settings.decision.hero.off')}
              dot
            />
            <StatusPill
              variant="info"
              label={`${t('settings.decision.hero.model')}: ${activeModel || t('settings.openrouter.panel.noneSelected')}`}
            />
            {!visionEnabled && <StatusPill variant="warn" label={t('settings.decision.hero.visionOff')} />}
          </>
        }
      />
      <GlassSection
        title={t('settings.vision.panel.decisionHeader')}
        icon={Radar}
        description={t('settings.decision.section.description')}
      >
        {provider !== 'llamaServer' && <TextOnlyModelNotice t={t} provider={provider} model={activeModel} />}
        <BentoGrid>
          <VisionDecisionCard
            t={t}
            enabled={enabled}
            threshold={configNum(config, 'vision.decisionThreshold', 0.5)}
            onSave={onSave}
          />
          <DecisionProviderCard
            t={t}
            config={config}
            provider={provider}
            model={configStr(config, 'vision.decisionModel')}
            onSave={onSave}
          />
          {provider === 'openrouter' && (
            <div className="col-span-full basis-full!">
              <OpenRouterModelPanel
                activeModel={openrouterModel}
                apiKey={configStr(config, 'apiKeys.openrouter')}
                configPath="vision.decisionOpenrouterModel"
                visionOnly
                decisionOnly
                onSave={onSave}
              />
            </div>
          )}
        </BentoGrid>
      </GlassSection>
    </div>
  )
}
