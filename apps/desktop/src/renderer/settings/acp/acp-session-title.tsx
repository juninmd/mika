import type { AcpSessionMetadata } from '@mika/sdk/contracts'
import { Pencil } from 'lucide-react'
import { type KeyboardEvent, useRef, useState } from 'react'
import { useI18n } from '../../src/hooks/useI18n'
import { isDelegatedSession } from '../../src/lib/acp-session-helpers'
import { ICON_BUTTON } from './acp-styles'
import type { AcpScreen } from './use-acp-screen'

const MAX_TITLE = 80

function TitleField({ title, onDone }: { title: string; onDone: (title: string | null) => void }) {
  const { t } = useI18n()
  // Leaving the field after Enter or Esc must not finish the edit a second time.
  const finished = useRef(false)
  const finish = (value: string | null) => {
    if (finished.current) return
    finished.current = true
    onDone(value === title ? null : value)
  }
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'Enter') finish(event.currentTarget.value.trim())
    if (event.key !== 'Escape') return
    event.stopPropagation()
    finish(null)
  }
  return (
    <input
      ref={(field) => field?.focus()}
      defaultValue={title}
      maxLength={MAX_TITLE}
      aria-label={t('settings.acp.sessions.name')}
      placeholder={t('settings.acp.sessions.nameAuto')}
      onFocus={(event) => event.currentTarget.select()}
      onBlur={(event) => finish(event.currentTarget.value.trim())}
      onKeyDown={onKeyDown}
      className="h-8 w-80 min-w-0 rounded-lg border border-accent-rim bg-bg-surface px-2 text-sm font-semibold text-text-main outline-none placeholder:font-normal placeholder:text-text-subtle"
    />
  )
}

export function AcpSessionTitle({ screen, session }: { screen: AcpScreen; session: AcpSessionMetadata }) {
  const { t } = useI18n()
  const [editing, setEditing] = useState(false)
  const title = screen.titleOf(session)
  if (editing) {
    return (
      <TitleField
        title={title}
        onDone={(next) => {
          setEditing(false)
          if (next !== null) void screen.renameSession(session, next)
        }}
      />
    )
  }
  return (
    <div className="group/title flex min-w-0 items-center gap-1">
      <h3 className="min-w-0 truncate font-sans text-sm font-semibold text-text-main">{title}</h3>
      {!isDelegatedSession(session) && (
        <button
          type="button"
          className={`${ICON_BUTTON} opacity-0 focus-visible:opacity-100 group-hover/title:opacity-100`}
          disabled={screen.busy}
          title={t('settings.acp.sessions.rename')}
          aria-label={t('settings.acp.sessions.rename')}
          onClick={() => setEditing(true)}
        >
          <Pencil size={13} aria-hidden="true" />
        </button>
      )}
    </div>
  )
}
