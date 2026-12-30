import { memo, useCallback, useEffect, useState } from 'react'
import { AppAvatarLayer, AppDialogs } from './AppLayers'
import { AcpPermissionGate } from './components/acp/AcpPermissionDialog'
import { AgentTasksHud } from './components/agent-tasks/AgentTasksHud'
import { BootOverlay } from './components/app/BootOverlay'
import { ChatComposer } from './components/app/ChatComposer'
import { HudLayer } from './components/app/HudLayer'
import { PanelLayer } from './components/app/PanelLayer'
import { StageBackdrop } from './components/app/StageBackdrop'
import { StageGrip } from './components/app/StageGrip'
import { CommandPalette } from './components/CommandPalette'
import { DockContainer } from './components/DockContainer'
import { EdgeDock } from './components/dock/EdgeDock'
import { EffectOverlay } from './components/effects/EffectOverlay'
import { FestiveCountdown } from './components/effects/FestiveCountdown'
import { ScreenBurstOverlay } from './components/effects/ScreenBurstOverlay'
import { EmoteWheel } from './components/emotes/EmoteWheel'
import { GameResumeRecapOverlay } from './components/hud/GameResumeRecapCard'
import { LegalGate } from './components/LegalGate'
import { MikaContextMenu } from './components/MikaContextMenu'
import { NeuralWheel } from './components/NeuralWheel'
import { NotificationContainer } from './components/NotificationToast'
import { ProactiveThoughtBubble } from './components/ProactiveThoughtBubble'
import { ScreenAskOverlay } from './components/screen-ask/ScreenAskOverlay'
import { UpdatePrompt } from './components/UpdatePrompt'
import { useAcpEventBridge } from './hooks/useAcpEventBridge'
import { useActionSummaryBridge } from './hooks/useActionSummary'
import { useAppShell } from './hooks/useAppShell'
import { useClickThrough } from './hooks/useClickThrough'
import { useEmoteWheel } from './hooks/useEmoteWheel'
import { useFestiveShow } from './hooks/useFestiveShow'
import { useHudLayout } from './hooks/useHudLayout'
import { useLegalGate } from './hooks/useLegalGate'
import { useMikaContextMenu } from './hooks/useMikaContextMenu'
import { useMikaMenuItems } from './hooks/useMikaMenuItems'
import { useMiniMode, useMiniModeGuard, useMiniModeStyle } from './hooks/useMiniMode'
import { useNeuralWheel } from './hooks/useNeuralWheel'
import { usePromptSuggestionSync } from './hooks/usePromptSuggestionSync'
import { useProviderHealthIndicator } from './hooks/useProviderHealthIndicator'
import { useRuntimeEvents } from './hooks/useRuntimeEvents'
import { useScreenAskSync } from './hooks/useScreenAskSync'
import { useSelfieStudio } from './hooks/useSelfieStudio'
import { useSongDance } from './hooks/useSongDance'
import { useSpeechMute } from './hooks/useSpeechMute'
import { useStageFree, useStageMargin } from './hooks/useStage'
import { useTheme } from './hooks/useTheme'
import { useToolApprovalGate } from './hooks/useToolApprovalGate'
import { useUpdateChecker } from './hooks/useUpdateChecker'
import { useWidgetReplies } from './hooks/useWidgetReplies'
import { replayImagePreviews } from './lib/attachment-replay'
import type { EmoteId } from './lib/emote-catalog'
import { lastRequest } from './lib/last-request'
import { layerStyle } from './lib/layer-styles'
import { isDockStyle, miniOverlayOpen } from './lib/mini-mode'
import { handleWindowDragPointerDown } from './lib/window-drag'
import { useChatStore } from './store/useChatStore'
import { useScreenAskStore } from './store/useScreenAskStore'
import { useUIStore } from './store/useUIStore'

export const App = memo(function App() {
  useTheme()
  useAcpEventBridge()
  useActionSummaryBridge()
  useStageMargin()
  const stageFree = useStageFree()
  useClickThrough()
  usePromptSuggestionSync()
  useScreenAskSync()
  const speechMute = useSpeechMute()
  const handleScreenAsk = useCallback(() => void useScreenAskStore.getState().start(), [])
  const update = useUpdateChecker()
  const providerDown = useProviderHealthIndicator()
  const { isOpen: wheelOpen, position: wheelPos, openWheel, closeWheel } = useNeuralWheel()
  const { pending: approvalPending, approve, deny } = useToolApprovalGate()
  const legalGate = useLegalGate()

  const [showTelemetryOptIn, setShowTelemetryOptIn] = useState(false)

  useRuntimeEvents(setShowTelemetryOptIn)

  const shell = useAppShell()
  const {
    input,
    setInput,
    appStatus,
    micEnabled,
    sttEnabled,
    inputMode,
    vadIsSpeaking,
    speechHeld,
    pinned,
    showInput,
    showHistory,
    toggleOverlay,
    closeOverlays,
    messages,
    mikaReady,
    backgroundMode,
    backgroundSolidColor,
    capabilities,
    activeTool,
    ttsIsPlaying,
    voiceLang,
    notifications,
    dismiss,
    handleSend,
    handleSendText,
    sendMessage,
    handleToggleMic,
    handleSetMic,
    handleTogglePin,
    handleClearHistory,
    handleChatSessionChanged,
    cancelActiveTurn,
    sendEditedMessage,
    stopSpeaking,
    stopTurn,
    expression,
    volumeRef,
  } = shell
  useWidgetReplies(sendMessage)
  const hudLayout = useHudLayout()

  const retryLastMessage = useCallback(() => {
    const request = lastRequest(useChatStore.getState().messages)
    if (!request) return
    const replay = replayImagePreviews(request.previews)
    void sendMessage(request.text, 'text', replay.attachments, replay.previews)
  }, [sendMessage])

  const handleOpenInput = useCallback(() => toggleOverlay('input'), [toggleOverlay])
  const handleOpenHistory = useCallback(() => toggleOverlay('history'), [toggleOverlay])

  // Mini: só a cabeça num quadrado pequeno — HUD, dock e painéis não cabem e saem de cena.
  const mini = useMiniMode() === true
  const emotes = useEmoteWheel({
    enabled: !mini && !wheelOpen && approvalPending === null && !legalGate.needed && !legalGate.failed,
  })
  const closeEmotes = emotes.close
  const rehearseMidnight = useFestiveShow(emotes.perform)
  const isAnswering =
    ttsIsPlaying || activeTool !== null || ['thinking', 'acting', 'confirming', 'speaking'].includes(appStatus)
  useSongDance({
    request: emotes.request,
    perform: emotes.perform,
    // Not the mic: with loudspeakers on, the song itself passes for someone talking to her.
    idle: !isAnswering && input === '' && !emotes.isOpen && !mini,
  })
  const playFromWheel = (name: EmoteId) => {
    // The wheel's countdown is the real one: the last ten seconds of the year and its party, on any day.
    if (name === 'countdown' && rehearseMidnight()) closeEmotes()
    else emotes.play(name)
  }
  // Here and not with the avatar: the edge dock has none on screen, and she still sends photos from there.
  useSelfieStudio(shell.live2dModelPath)
  // Dock de borda: o mesmo modo mini, mas uma coluna na lateral com o ícone e o chat compacto.
  const miniStyle = useMiniModeStyle()
  const dockSide = mini && isDockStyle(miniStyle) ? miniStyle : null
  useEffect(() => {
    if (dockSide) document.body.dataset.edgeDock = 'true'
    else delete document.body.dataset.edgeDock
  }, [dockSide])
  const crisisOpen = useChatStore((s) => s.crisisRegion !== null)
  // The store's own close: the shell's `closeOverlays` also switches the mic off, and mini is voice-first.
  const closeForMini = useCallback(() => {
    useUIStore.getState().closeOverlays()
    closeWheel()
    closeEmotes()
  }, [closeWheel, closeEmotes])
  useMiniModeGuard(
    mini,
    approvalPending !== null || showTelemetryOptIn || crisisOpen || legalGate.needed || legalGate.failed,
    miniOverlayOpen({ style: miniStyle, showInput, showHistory, wheelOpen: wheelOpen || emotes.isOpen }),
    closeForMini,
  )

  const { anchor: menuAnchor, open: openContextMenu, close: closeContextMenu } = useMikaContextMenu()
  const menuItems = useMikaMenuItems({
    mini,
    miniStyle,
    pinned,
    micEnabled,
    onTogglePin: handleTogglePin,
    onOpenChat: handleOpenInput,
    onOpenHistory: handleOpenHistory,
    onToggleMic: handleToggleMic,
    onClearHistory: handleClearHistory,
    onSendMessage: sendMessage,
    onScreenAsk: handleScreenAsk,
  })

  const isTransparentMode = backgroundMode === 'transparent'

  return (
    <>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: full-window background shell — a right-click surface for the app's own context menu, not a focusable/keyboard-operable widget. */}
      <div
        className={`stage select-none bg-transparent text-text-main ${stageFree ? '' : 'overflow-clip'}`}
        inert={legalGate.needed || legalGate.failed}
        onContextMenu={openContextMenu}
        onPointerDown={(e) => handleWindowDragPointerDown(e.nativeEvent)}
      >
        {!stageFree && <div className="electron-drag absolute left-0 right-0 top-0 h-10" style={layerStyle('hud')} />}

        <StageBackdrop backgroundMode={backgroundMode} backgroundSolidColor={backgroundSolidColor} />

        <EffectOverlay />
        <ScreenBurstOverlay behind />
        <ScreenBurstOverlay />
        {!mini && !dockSide && <FestiveCountdown />}

        <ScreenAskOverlay />
        <AcpPermissionGate variant="modal" />

        {!mikaReady && !isTransparentMode && <BootOverlay />}

        {dockSide ? (
          <EdgeDock
            side={dockSide}
            appStatus={appStatus}
            speaking={ttsIsPlaying}
            micEnabled={micEnabled}
            vadIsSpeaking={vadIsSpeaking}
            chatOpen={showInput}
            messages={messages}
            input={input}
            setInput={setInput}
            onSend={handleSend}
            onToggleChat={handleOpenInput}
            onToggleMic={handleToggleMic}
            onAsk={sendMessage}
          />
        ) : (
          <AppAvatarLayer shell={shell} headOnly={mini} action={emotes.request} />
        )}

        {!mini && (
          <>
            <HudLayer
              layout={hudLayout}
              backgroundMode={backgroundMode}
              appStatus={appStatus}
              activeTool={activeTool}
              micEnabled={micEnabled}
              vadIsSpeaking={vadIsSpeaking}
              speechHeld={speechHeld}
              ttsIsPlaying={ttsIsPlaying}
              volumeRef={volumeRef}
              expression={expression}
              providerDown={providerDown}
              visionEnabled={capabilities.canSeeScreen}
              memoryEnabled={capabilities.canLearn}
              mikaReady={mikaReady}
              speechMutedRemainingMs={speechMute.remainingMs}
              onToggleMic={handleToggleMic}
              onUnmuteSpeech={speechMute.unmute}
              onScreenAsk={handleScreenAsk}
              retryLastMessage={retryLastMessage}
            />

            <GameResumeRecapOverlay anchor={hudLayout.gameRecap} onAsk={sendMessage} />

            <AgentTasksHud layout={hudLayout} chatOpen={showInput} />

            <PanelLayer
              showHistory={showHistory}
              messages={messages}
              closeOverlays={closeOverlays}
              handleClearHistory={handleClearHistory}
              onCancelTurn={cancelActiveTurn}
              onEditSend={sendEditedMessage}
              onSessionChanged={handleChatSessionChanged}
            />

            {showInput && (
              <div className="absolute inset-0 pointer-events-none" style={layerStyle('chat')}>
                <div className="pointer-events-auto">
                  <ChatComposer
                    value={input}
                    onChange={setInput}
                    onSend={handleSend}
                    onSendText={handleSendText}
                    onClose={closeOverlays}
                    speechLang={voiceLang}
                  />
                </div>
              </div>
            )}

            <div className="absolute inset-x-0 bottom-0 flex justify-center" style={layerStyle('dock')}>
              <DockContainer
                backgroundMode={backgroundMode}
                appStatus={appStatus}
                micEnabled={micEnabled}
                vadIsSpeaking={vadIsSpeaking}
                pinned={pinned}
                showInput={showInput}
                showHistory={showHistory}
                onToggleMic={handleToggleMic}
                onSetMic={handleSetMic}
                onOpenInput={handleOpenInput}
                onOpenHistory={handleOpenHistory}
                onOpenWheel={() => openWheel()}
                ttsIsPlaying={ttsIsPlaying}
                onStop={stopTurn}
                sttEnabled={sttEnabled}
                inputMode={inputMode}
                updateAvailable={update.available}
                providerDown={providerDown}
              />
            </div>

            <NotificationContainer
              notifications={notifications}
              onDismiss={dismiss}
              anchor={hudLayout.toasts}
              covered={approvalPending !== null}
            />
            <ProactiveThoughtBubble anchor={hudLayout.toasts} />
            <UpdatePrompt update={update} anchor={hudLayout.toasts} />
            <CommandPalette micEnabled={micEnabled} onScreenAsk={handleScreenAsk} />

            <NeuralWheel
              isOpen={wheelOpen}
              onClose={closeWheel}
              position={wheelPos}
              onCommand={sendMessage}
              micEnabled={micEnabled}
              onToggleMic={handleToggleMic}
              pinned={pinned}
              onTogglePin={handleTogglePin}
              onOpenChat={handleOpenInput}
              onClearChat={handleClearHistory}
              ttsIsPlaying={ttsIsPlaying}
              onStopTTS={stopSpeaking}
              speechMutedRemainingMs={speechMute.remainingMs}
              onToggleSpeechMute={speechMute.toggle}
              onOpenEmotes={emotes.open}
              onScreenAsk={handleScreenAsk}
            />
            <EmoteWheel
              isOpen={emotes.isOpen}
              releaseToPlay={emotes.heldKey}
              onClose={emotes.close}
              onPlay={playFromWheel}
            />
          </>
        )}

        <StageGrip />
        <MikaContextMenu anchor={menuAnchor} items={menuItems} onClose={closeContextMenu} />

        <AppDialogs
          showTelemetryOptIn={showTelemetryOptIn}
          setShowTelemetryOptIn={setShowTelemetryOptIn}
          approvalPending={approvalPending}
          approve={approve}
          deny={deny}
          approvalAnchor={{
            centerX: hudLayout.bubbleRect.x + hudLayout.bubbleRect.width / 2,
            top: hudLayout.bubble.y,
          }}
        />
      </div>
      <div className="stage pointer-events-none *:pointer-events-auto">
        <LegalGate gate={legalGate} />
      </div>
    </>
  )
})
