import { AnimatePresence } from 'framer-motion'
import { lazy, Suspense } from 'react'
import { AvatarAura } from './components/app/AvatarAura'
import { AvatarStageBoundary } from './components/app/AvatarStageBoundary'
import type { AvatarActionRequest } from './components/avatar/avatar-canvas.types'
import { isSpriteModelPath } from './components/avatar/sprite-engine'
import { isVrmModelPath } from './components/avatar/vrm-look'
import { CrisisResourcesCard } from './components/CrisisResourcesCard'
import { EmojiReactionLayer } from './components/EmojiReaction'
import { PluginSlot } from './components/PluginSlot'
import { SelfieViewer } from './components/selfie/SelfieViewer'
import { TelemetryOptIn } from './components/TelemetryOptIn'
import { ToolApprovalDialog } from './components/ToolApprovalDialog'
import type { useAppShell } from './hooks/useAppShell'
import { useAvatarMood } from './hooks/useAvatarMood'
import { useEmoteSounds } from './hooks/useEmoteSounds'
import { useFestiveAmbience } from './hooks/useFestive'
import type { useToolApprovalGate } from './hooks/useToolApprovalGate'
import { layerStyle } from './lib/layer-styles'

const Live2DCanvas = lazy(() => import('./components/Live2DCanvas').then((m) => ({ default: m.Live2DCanvas })))
const VrmCanvas = lazy(() => import('./components/VrmCanvas').then((m) => ({ default: m.VrmCanvas })))
const SpriteCanvas = lazy(() => import('./components/SpriteCanvas').then((m) => ({ default: m.SpriteCanvas })))

type AvatarLayerProps = { shell: ReturnType<typeof useAppShell>; headOnly: boolean; action: AvatarActionRequest | null }

export function AppAvatarLayer({ shell, headOnly, action }: AvatarLayerProps) {
  const {
    appStatus,
    expression,
    mouseTracking,
    live2dModelPath,
    live2dReady,
    volumeRef,
    vowelsRef,
    mousePosRef,
    reactions,
    ttsIsPlaying,
    handleAvatarInteract,
    expressionIntensity,
    cue,
    phase,
    tone,
  } = shell
  const isSpeaking = appStatus === 'speaking' || ttsIsPlaying
  useEmoteSounds(isSpeaking)
  useFestiveAmbience(!headOnly)
  const mood = useAvatarMood()
  // O caminho do modelo decide o canvas: .vrm → three-vrm, sprite/* → imagem animada, senão Live2D.
  const AvatarCanvas = isVrmModelPath(live2dModelPath)
    ? VrmCanvas
    : isSpriteModelPath(live2dModelPath)
      ? SpriteCanvas
      : Live2DCanvas
  // `key` on the boundary: picking another skin remounts it, so one failed model doesn't blank the stage for good.

  return (
    <div className="absolute inset-0" style={layerStyle('avatar')}>
      {live2dReady && <AvatarAura status={appStatus} />}
      {live2dReady && (
        <AvatarStageBoundary key={live2dModelPath}>
          <Suspense fallback={null}>
            <AvatarCanvas
              expression={expression}
              intensity={expressionIntensity}
              cue={cue}
              phase={phase}
              tone={tone}
              mood={mood}
              modelPath={live2dModelPath}
              isSpeaking={isSpeaking}
              volumeRef={volumeRef}
              vowelsRef={vowelsRef}
              mouseRef={mouseTracking ? mousePosRef : undefined}
              onAvatarInteract={handleAvatarInteract}
              headOnly={headOnly}
              action={action}
            />
          </Suspense>
        </AvatarStageBoundary>
      )}
      <EmojiReactionLayer reactions={reactions} />
      <PluginSlot name="avatar-overlay" />
    </div>
  )
}

type AppDialogsProps = {
  showTelemetryOptIn: boolean
  setShowTelemetryOptIn: (show: boolean) => void
} & Pick<ReturnType<typeof useToolApprovalGate>, 'approve' | 'deny'> & {
    approvalPending: ReturnType<typeof useToolApprovalGate>['pending']
    /** The bubble slot: the approval card opens where her reply would, and grows up from there when it needs the room. */
    approvalAnchor: { centerX: number; top: number }
  }

export function AppDialogs({
  showTelemetryOptIn,
  setShowTelemetryOptIn,
  approvalPending,
  approve,
  deny,
  approvalAnchor,
}: AppDialogsProps) {
  return (
    <>
      {showTelemetryOptIn && <TelemetryOptIn onDismiss={() => setShowTelemetryOptIn(false)} />}
      <CrisisResourcesCard />
      <SelfieViewer />

      <AnimatePresence mode="wait">
        {approvalPending && (
          <ToolApprovalDialog
            key={`approval-${approvalPending.toolCallId}`}
            toolCallId={approvalPending.toolCallId}
            toolName={approvalPending.toolName}
            args={approvalPending.args}
            suggestAlways={approvalPending.suggestAlways}
            canDenyAlways={approvalPending.canDenyAlways}
            critical={approvalPending.critical}
            expiresAt={approvalPending.expiresAt}
            onApprove={approve}
            onDeny={deny}
            anchor={approvalAnchor}
          />
        )}
      </AnimatePresence>
    </>
  )
}
