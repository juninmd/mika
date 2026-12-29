import { StatusPill } from '@mika/sdk-ui/settings'
import { useState } from 'react'
import { gateLevelForThreshold } from '../../../settings/voice/mic-calibration'
import { useMicLevelMeter } from '../../hooks/useMicLevelMeter'
import { useShortcutKey } from '../../lib/shortcut-state'
import { KeyboardIcon, MicrophoneIcon } from '../Icons'
import { Keys } from '../settings/shortcuts/Keys'
import { AssetPreparationProgress } from './AssetPreparationProgress'
import { PrimaryButton, SecondaryButton } from './WizardPrimitives'
import type { WizardCopy } from './wizard-copy'
import type { SttSelection } from './wizard-stt'
import type { TtsSelection } from './wizard-tts'

// Keys come from the same state the dock hints read; this copy only says what they do.
const DONE_SHORTCUTS = [
  ['toggleInput', 'shortcutsChat'],
  ['toggleMic', 'shortcutsMic'],
  ['pushToTalk', 'shortcutsPushToTalk'],
  ['history', 'shortcutsHistory'],
] as const

const MIC_DISPLAY_MAX = 0.5

function MicCheck({ copy }: { copy: WizardCopy['done'] }) {
  const meter = useMicLevelMeter()
  const [heard, setHeard] = useState(false)
  // Default `voice.voiceActivityThreshold` gate: crossing it is what makes her start listening.
  const gate = gateLevelForThreshold(0.5)
  if (meter.running && !heard && meter.level >= gate) setHeard(true)
  const status = meter.failed ? copy.micCheckFailed : heard ? copy.micCheckHeard : copy.micCheckHint
  return (
    <div className="mt-2 flex items-center gap-3 rounded-xl border border-border-subtle bg-surface-raise p-2 sm:p-2.5">
      <button
        type="button"
        aria-pressed={meter.running}
        onClick={() => (meter.running ? meter.stop() : void meter.start())}
        className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-border-subtle bg-bg-deep px-2.5 py-1.5 text-xs font-bold text-text-main transition hover:border-border-strong active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
      >
        <MicrophoneIcon className="size-3.5" aria-hidden="true" />
        {meter.running ? copy.micCheckStop : copy.micCheckStart}
      </button>
      <div className="min-w-0 flex-1">
        <div aria-hidden="true" className="relative h-2 overflow-hidden rounded-full bg-bg-deep">
          <div
            className={`h-full rounded-full transition-[width] duration-100 ${heard ? 'bg-ok' : 'bg-accent'}`}
            style={{ width: `${Math.min(100, (meter.level / MIC_DISPLAY_MAX) * 100)}%` }}
          />
          <div
            className="absolute inset-y-0 w-0.5 bg-text-muted"
            style={{ left: `${(gate / MIC_DISPLAY_MAX) * 100}%` }}
          />
        </div>
        <p
          role="status"
          className={`mt-1 truncate text-caption ${meter.failed ? 'text-danger' : heard ? 'text-ok' : 'text-text-muted'}`}
        >
          {status}
        </p>
      </div>
    </div>
  )
}

export function DoneStep({
  copy,
  assetsCopy,
  llmConfigured,
  llmProvider,
  llmModel,
  tts,
  listening,
  stt,
  localEmbedding,
  onBack,
  onComplete,
}: {
  copy: WizardCopy['done']
  assetsCopy: WizardCopy['assets']
  llmConfigured: boolean
  llmProvider: string
  llmModel: string
  tts: TtsSelection
  /** Toggle de microfone do passo de privacidade — define se os modelos de áudio local baixam. */
  listening: boolean
  stt: SttSelection
  localEmbedding: boolean
  onBack: () => void
  onComplete: () => void
}) {
  const [isReady, setIsReady] = useState(false)
  const keyOf = useShortcutKey()

  return (
    <div className="flex flex-col">
      <div className="flex items-center gap-2">
        <StatusPill variant={llmConfigured ? 'ok' : 'pending'} label={copy.badge} dot className="w-fit " />
      </div>
      <h2 className="mt-2 text-xl font-semibold tracking-tight text-text-main md:text-2xl">{copy.title}</h2>
      <p className="mt-1 text-xs leading-relaxed text-text-muted">{copy.description}</p>
      {/* Skipping the brain step must not end on a "ready" screen that never says chat won't answer. */}
      {!llmConfigured && (
        <div role="status" className="mt-3 rounded-2xl border border-warn-rim bg-warn-soft p-3 text-caption text-warn">
          <p className="font-semibold">
            {copy.brainLabel}: {copy.brainPendingValue}
          </p>
          <p className="mt-0.5 leading-relaxed">{copy.brainPendingDescription}</p>
        </div>
      )}

      <AssetPreparationProgress
        copy={assetsCopy}
        llmConfigured={llmConfigured}
        llmProvider={llmProvider}
        llmModel={llmModel}
        tts={tts}
        listening={listening}
        stt={stt}
        localEmbedding={localEmbedding}
        onReadyStateChange={setIsReady}
      />

      <MicCheck copy={copy} />

      <div className="mt-3 rounded-2xl border border-border-subtle bg-surface-raise p-3 sm:p-3.5">
        <div className="flex items-center gap-2 text-micro font-semibold text-accent">
          <KeyboardIcon className="size-3.5" aria-hidden="true" />
          {copy.shortcutsTitle}
        </div>
        <ul className="mm-stagger mt-2.5 grid gap-x-4 gap-y-2 sm:grid-cols-2">
          {DONE_SHORTCUTS.map(([id, text]) => {
            const key = keyOf(id)
            if (!key) return null
            return (
              <li key={id} className="flex items-center gap-2 text-caption text-text-main">
                <Keys combination={key} />
                <span className="min-w-0">{copy[text]}</span>
              </li>
            )
          })}
        </ul>
      </div>

      {/* Back waits for the downloads: returning and re-entering would start a second download of the same file. */}
      <div className="mt-4 flex items-center justify-between gap-2">
        <SecondaryButton onClick={onBack} disabled={!isReady}>
          {assetsCopy.back}
        </SecondaryButton>
        <PrimaryButton onClick={onComplete} disabled={!isReady}>
          {isReady ? copy.enter : assetsCopy.preparing}
        </PrimaryButton>
      </div>
    </div>
  )
}
