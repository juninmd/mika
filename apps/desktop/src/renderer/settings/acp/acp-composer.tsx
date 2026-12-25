import { GlassSelect } from '@mika/sdk-ui/settings'
import { ArrowUp, Loader2, RotateCcw, Square } from 'lucide-react'
import { type KeyboardEvent, useId } from 'react'
import { BTN } from '../../../features/mcp/renderer/mcp-ui'
import { HarnessIcon } from '../../src/components/acp/HarnessIcon'
import { useI18n } from '../../src/hooks/useI18n'
import { configState, presetState } from './acp-config-options'
import { AttachedImages, AttachImageButton, pasteImages } from './acp-prompt-images'
import { AcpQueuedPrompts } from './acp-queued-prompts'
import { AcpSlashMenu } from './acp-slash-menu'
import { ROUND_SEND, ROUND_STOP } from './acp-styles'
import { isWorkingStatus } from './acp-view'
import type { AcpScreen } from './use-acp-screen'
import { useAcpSlashMenu } from './use-acp-slash-menu'

// WebKit reports `isComposing: false` on the Enter that confirms an IME candidate; 229 still marks it.
const IME_KEY_CODE = 229

function submitOnEnter(event: KeyboardEvent<HTMLTextAreaElement>) {
  if (event.key !== 'Enter' || event.shiftKey) return
  if (event.nativeEvent.isComposing || event.keyCode === IME_KEY_CODE) return
  event.preventDefault()
  event.currentTarget.form?.requestSubmit()
}

function ConfigSelects({ screen }: { screen: AcpScreen }) {
  const { t } = useI18n()
  const active = screen.activeSession
  const agents = (screen.view?.acpAgents ?? []).map((item) => ({
    value: item.id,
    label: item.name,
    icon: <HarnessIcon id={item.id} name={item.name} />,
  }))
  const model = configState(screen, 'model', t)
  const mode = configState(screen, 'mode', t)
  const preset = presetState(screen, t)
  return (
    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
      {!active && (
        <GlassSelect
          compact
          label={t('settings.acp.header.harness')}
          options={agents}
          value={screen.agentId}
          onChange={screen.chooseAgent}
          disabled={screen.busy || agents.length <= 1}
        />
      )}
      <GlassSelect compact label={t('settings.acp.header.model')} {...model} onChange={screen.changeModel} />
      <GlassSelect compact label={t('settings.acp.header.mode')} {...mode} onChange={screen.changeMode} />
      {screen.presets.length > 0 && (
        <GlassSelect compact label={t('settings.acp.header.preset')} {...preset} onChange={screen.changePreset} />
      )}
    </div>
  )
}

function StopButton({ screen }: { screen: AcpScreen }) {
  const { t } = useI18n()
  return (
    <button
      type="button"
      data-testid="acp-cancel-session"
      className={ROUND_STOP}
      disabled={screen.busy || screen.activeSession?.status === 'cancelling'}
      title={t('settings.acp.header.cancel')}
      aria-label={t('settings.acp.header.cancel')}
      onClick={() => void screen.cancelSession()}
    >
      <Square size={13} fill="currentColor" aria-hidden="true" />
    </button>
  )
}

function SendButton({ screen, canSend }: { screen: AcpScreen; canSend: boolean }) {
  const { t } = useI18n()
  const label = t(screen.canQueue ? 'settings.acp.composer.queueAdd' : 'settings.acp.composer.send')
  return (
    <button type="submit" className={ROUND_SEND} disabled={!canSend} title={label} aria-label={label}>
      {screen.busy ? (
        <Loader2 size={16} className="animate-spin" aria-hidden="true" />
      ) : (
        <ArrowUp size={17} aria-hidden="true" />
      )}
    </button>
  )
}

function useHint(screen: AcpScreen): string {
  const { t } = useI18n()
  const status = screen.activeSession?.status
  if (!screen.activeSession && screen.busy) return t('settings.acp.create.creating')
  if (!screen.activeSession && !screen.cwd.trim()) return t('settings.acp.composer.needFolder')
  if (status === 'awaiting_permission') return t('settings.acp.composer.permissionHint')
  if (screen.canQueue) return t('settings.acp.composer.runningHint')
  if (isWorkingStatus(status)) return t('settings.acp.composer.delegatedHint')
  return t('settings.acp.composer.hint')
}

/** Shown in place of the prompt box when nothing typed there could reach the agent. */
function ClosedNotice({ screen }: { screen: AcpScreen }) {
  const { t } = useI18n()
  const active = screen.activeSession
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-border-subtle bg-bg-surface px-4 py-3">
      <p className="min-w-0 flex-1 text-caption text-text-muted">
        {t(screen.neverOpenedActive ? 'settings.acp.composer.delegatedHint' : 'settings.acp.composer.inactiveHint')}
      </p>
      {active && !screen.neverOpenedActive && (
        <button
          type="button"
          className={BTN.primary}
          disabled={screen.busy}
          onClick={() => void screen.resumeSession(active)}
        >
          <RotateCcw size={13} aria-hidden="true" />
          {t('settings.acp.sessions.resume')}
        </button>
      )}
    </div>
  )
}

export function AcpComposer({ screen }: { screen: AcpScreen }) {
  const { t } = useI18n()
  const fieldId = useId()
  const hint = useHint(screen)
  const { draft, setDraft } = screen
  const menu = useAcpSlashMenu(screen.activeSession?.id, draft, setDraft)
  const listId = `${fieldId}-commands`
  if (screen.isClosedActive) return <ClosedNotice screen={screen} />
  const ready = screen.activeSession ? screen.canPromptActive || screen.canQueue : Boolean(screen.cwd.trim())
  const canSend = ready && !screen.busy && Boolean(draft.trim())
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        if (canSend) void screen.submitDraft()
      }}
    >
      <AcpQueuedPrompts screen={screen} />
      <div className="relative rounded-2xl border border-border-strong bg-bg-surface shadow-soft transition focus-within:border-accent-rim">
        <AcpSlashMenu menu={menu} listId={listId} />
        <label htmlFor={fieldId} className="sr-only">
          {t('settings.acp.composer.label')}
        </label>
        <AttachedImages screen={screen} />
        <textarea
          id={fieldId}
          rows={2}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onPaste={(event) => screen.canAttachImages && pasteImages(event, screen.addImages)}
          onKeyDown={(event) => {
            if (!menu.handleKey(event)) submitOnEnter(event)
          }}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={menu.isOpen}
          aria-controls={listId}
          aria-activedescendant={menu.isOpen ? `${listId}-${menu.index}` : undefined}
          aria-describedby={`${fieldId}-hint`}
          placeholder={t('settings.acp.composer.placeholder')}
          className="block max-h-60 min-h-[4.25rem] w-full resize-none bg-transparent px-4 pb-1 pt-3 text-sm leading-relaxed text-text-main outline-none [field-sizing:content] placeholder:text-text-subtle"
        />
        <div className="flex items-end gap-2 px-2 pb-2">
          {screen.canAttachImages && <AttachImageButton screen={screen} />}
          <ConfigSelects screen={screen} />
          {screen.canCancelActive && <StopButton screen={screen} />}
          {(!screen.canCancelActive || canSend) && <SendButton screen={screen} canSend={canSend} />}
        </div>
      </div>
      <p id={`${fieldId}-hint`} className="mt-1.5 px-2 text-center text-caption text-text-subtle">
        {hint}
        {menu.available && ` · ${t('settings.acp.composer.commandsHint')}`}
      </p>
    </form>
  )
}
