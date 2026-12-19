import { MOTION } from '@mika/sdk-ui/settings'
import { motion } from 'framer-motion'
import { useEffect, useRef } from 'react'
import { useAcpPermissionGate } from '../../hooks/useAcpPermissionGate'
import { useI18n } from '../../hooks/useI18n'
import { trapTab } from '../tool-approval-focus'
import { AcpPermissionCard } from './AcpPermissionCard'

type Props = {
  /** Omit for the global modal (first pending request); pass a session for the embedded card. */
  sessionId?: string
  variant: 'modal' | 'embedded'
}

function ModalFrame({ children, onDismiss }: { children: React.ReactNode; onDismiss: () => void }) {
  const { t } = useI18n()
  const dialogRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onDismiss()
      }
    }
    document.addEventListener('keydown', onKey)
    dialogRef.current?.focus()
    return () => document.removeEventListener('keydown', onKey)
  }, [onDismiss])

  return (
    <div className="fixed inset-0 flex items-center justify-center p-4" style={{ zIndex: 'var(--layer-modal, 80)' }}>
      <div className="absolute inset-0 bg-bg-deep/50" aria-hidden="true" onClick={onDismiss} />
      <motion.div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={t('acp.permission.title')}
        tabIndex={-1}
        className="relative max-h-full w-[min(34rem,100%)] overflow-y-auto rounded-2xl border border-border-subtle bg-bg-deep shadow-2xl outline-none"
        {...MOTION.dialog}
        onKeyDown={(event) => {
          if (event.key === 'Tab') trapTab(dialogRef.current, event)
        }}
      >
        {children}
      </motion.div>
    </div>
  )
}

/** Global overlay for `AcpPermissionRequest`; also renders the inline card on the Coding Agents screen. */
export function AcpPermissionGate({ sessionId, variant }: Props) {
  const { t } = useI18n()
  const { request, pendingCount, busy, error, resolve } = useAcpPermissionGate(sessionId)
  if (!request) return null
  if (variant === 'embedded') {
    return (
      <div className="space-y-1">
        <AcpPermissionCard request={request} busy={busy} error={error} onResolve={(id) => void resolve(id)} compact />
        {pendingCount > 1 && (
          <p className="text-caption text-text-muted">{t('acp.permission.pendingMore', { count: pendingCount - 1 })}</p>
        )}
      </div>
    )
  }
  return (
    <ModalFrame onDismiss={() => void resolve(null)}>
      <AcpPermissionCard request={request} busy={busy} error={error} onResolve={(id) => void resolve(id)} />
      {pendingCount > 1 && (
        <p className="px-4 pb-3 text-caption text-text-muted">
          {t('acp.permission.pendingMore', { count: pendingCount - 1 })}
        </p>
      )}
    </ModalFrame>
  )
}
