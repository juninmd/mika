import type { FeatureSettingsDeclaration } from '@mika/sdk/contracts'
import { toDisplayError } from '@mika/sdk-ui'
import { useCallback, useMemo, useState } from 'react'
import { audioMimeFromBase64 } from '../../../settings/voice/tts-provider-constants'
import { useI18n } from '../../hooks/useI18n'
import { usePreviewAudio } from '../../hooks/usePreviewAudio'
import { getElectronApi } from '../../lib/shell-api'
import {
  buildFeatureValidationPayload,
  getFeatureValidationScenario,
  validationMessages,
} from './feature-validation-scenarios'

type FeatureValidationStatus = 'idle' | 'running' | 'success' | 'off' | 'error'

export type FeatureValidationState = {
  status: FeatureValidationStatus
  message: string
  /** Wall time of the real check, measured around the IPC call. */
  latencyMs?: number
  testedAt?: number
}

export function useFeatureValidation(feature: FeatureSettingsDeclaration) {
  const { t } = useI18n()
  const scenario = useMemo(() => getFeatureValidationScenario(feature), [feature])
  const payload = useMemo(() => buildFeatureValidationPayload(feature), [feature])
  const [state, setState] = useState<FeatureValidationState>({ status: 'idle', message: '' })

  const { play, stop, failed: audioFailed } = usePreviewAudio()

  const validate = useCallback(async () => {
    const messages = validationMessages(scenario, t)
    stop()
    setState({ status: 'running', message: messages.running })
    const started = performance.now()
    const done = (status: 'success' | 'off' | 'error', message: string) =>
      setState({ status, message, latencyMs: Math.round(performance.now() - started), testedAt: Date.now() })
    try {
      const result = await getElectronApi().runtime.testPlugin(payload)
      if (result.ok) done('success', result.message || messages.success)
      else done(result.off ? 'off' : 'error', result.message || messages.failure)
      // The voice check synthesizes a phrase: hearing it is the point of the button.
      if (result.audio)
        void play(payload.tabId ?? '', `data:${audioMimeFromBase64(result.audio)};base64,${result.audio}`)
    } catch (error) {
      done('error', toDisplayError(error, t('settings.tabHero.test.failed')))
    }
  }, [payload, play, scenario, stop, t])

  const reset = useCallback(() => {
    stop()
    setState({ status: 'idle', message: '' })
  }, [stop])

  return {
    state: audioFailed ? { ...state, status: 'error' as const, message: t('settings.audioPreview.failed') } : state,
    scenario,
    validate,
    reset,
    running: state.status === 'running',
  }
}
