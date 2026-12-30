import { memo } from 'react'
import { ChatHistoryPanel } from '../ChatHistoryPanel'
import type { StoredChatMessage } from '../chat-history-panel-utils'
import type { AppAttachmentPreview, AppMessage } from './app-shell.types'

interface PanelLayerProps {
  showHistory: boolean
  messages: AppMessage[]
  closeOverlays: () => void
  handleClearHistory: () => Promise<boolean>
  onCancelTurn?: () => Promise<void>
  onEditSend?: (text: string, previews?: AppAttachmentPreview[]) => void
  onSessionChanged?: (messages: StoredChatMessage[]) => void
}

export const PanelLayer = memo(function PanelLayer({
  showHistory,
  messages,
  closeOverlays,
  handleClearHistory,
  onCancelTurn,
  onEditSend,
  onSessionChanged,
}: PanelLayerProps) {
  return (
    <div className="absolute inset-0 pointer-events-none" style={{ zIndex: 'var(--layer-panels)' }}>
      {showHistory && (
        <div className="pointer-events-auto">
          <ChatHistoryPanel
            messages={messages}
            onClose={closeOverlays}
            onClear={handleClearHistory}
            onCancelTurn={onCancelTurn}
            onEditSend={onEditSend}
            onSessionChanged={onSessionChanged}
          />
        </div>
      )}
    </div>
  )
})
