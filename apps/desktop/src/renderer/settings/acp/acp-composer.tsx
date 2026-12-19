import { AuroraField } from '@mika/sdk-ui/settings'
import { Send } from 'lucide-react'
import { useState } from 'react'
import { BTN } from '../../../features/mcp/renderer/mcp-ui'
import { useI18n } from '../../src/hooks/useI18n'
import type { AcpScreen } from './use-acp-screen'

export function AcpComposer({ screen }: { screen: AcpScreen }) {
  const { t } = useI18n()
  const [text, setText] = useState('')
  const active = screen.activeSession
  const disabled = !active || !screen.canPromptActive || screen.busy
  const status = active?.status

  const submit = async () => {
    const trimmed = text.trim()
    if (!trimmed || disabled) return
    if (await screen.sendPrompt(trimmed)) setText('')
  }

  const hint = !active
    ? t('settings.acp.composer.noSession')
    : status === 'running' || status === 'cancelling'
      ? t('settings.acp.composer.runningHint')
      : status === 'awaiting_permission'
        ? t('settings.acp.composer.permissionHint')
        : !screen.canPromptActive
          ? t('settings.acp.composer.inactiveHint')
          : t('settings.acp.composer.hint')

  return (
    <form
      className="space-y-2"
      onSubmit={(event) => {
        event.preventDefault()
        void submit()
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
        if (event.shiftKey && !(event.metaKey || event.ctrlKey)) return
        event.preventDefault()
        void submit()
      }}
    >
      <AuroraField
        label={t('settings.acp.composer.label')}
        type="textarea"
        rows={2}
        value={text}
        onChange={setText}
        disabled={disabled}
        placeholder={t('settings.acp.composer.placeholder')}
      />
      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-0 flex-1 text-caption text-text-subtle">{hint}</p>
        <button
          type="submit"
          className={BTN.primary}
          disabled={disabled || !text.trim()}
          aria-label={t('settings.acp.composer.send')}
        >
          <Send size={13} aria-hidden="true" />
          {t('settings.acp.composer.send')}
        </button>
      </div>
    </form>
  )
}
