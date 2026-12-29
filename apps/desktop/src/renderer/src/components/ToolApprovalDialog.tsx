import { DURATION, MOTION } from '@mika/sdk-ui/settings'
import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'
import { TOOL_APPROVAL_COUNTDOWN_SECONDS } from '../../../shared/tool-approval-constants'
import { useI18n } from '../hooks/useI18n'
import { stageSize } from '../lib/stage'
import { ActionSummary } from './ActionSummary'
import { DelegateSummary } from './DelegateSummary'
import { LongerAnswers } from './ToolApprovalAnswers'
import { AlertTriangleIcon, ApprovalCountdownRing, ExactAction } from './ToolApprovalParts'
import { trapTab } from './tool-approval-focus'

interface ToolApprovalDialogProps {
  toolCallId: string
  toolName: string
  args: Record<string, unknown>
  /** Repeated one-time approvals of this action: promote "allow always" to a real button. */
  suggestAlways?: boolean
  /** A permanent denial can be stored for this call. */
  canDenyAlways?: boolean
  /** Dangerous or impossible to undo: only then the red warning shows. */
  critical?: boolean
  /** Epoch ms when the request stops being answerable. */
  expiresAt: number
  onApprove: (scope: 'once' | 'session' | 'always') => void
  onDeny: (always?: boolean) => void
  /** Preferred position from the HUD layout: the bubble slot (under her chin / beside her head). */
  anchor?: { centerX: number; top: number }
}

const CARD_MAX = 448
const EDGE = 12

/** The column the card lives in: under the bubble slot when there is one, inside the window always. */
function columnPlacement(anchor?: { centerX: number }): React.CSSProperties {
  const width = Math.min(CARD_MAX, stageSize().width - EDGE * 2)
  const center = anchor?.centerX ?? stageSize().width / 2
  const left = Math.min(Math.max(center - width / 2, EDGE), stageSize().width - width - EDGE)
  return { left, width, top: EDGE, bottom: EDGE }
}

function secondsUntil(epochMs: number): number {
  return Math.max(0, Math.ceil((epochMs - Date.now()) / 1000))
}

export function ToolApprovalDialog({
  toolCallId,
  toolName,
  args,
  suggestAlways,
  canDenyAlways,
  critical,
  expiresAt,
  onApprove,
  onDeny,
  anchor,
}: ToolApprovalDialogProps) {
  const { t } = useI18n()
  const [countdown, setCountdown] = useState(() => secondsUntil(expiresAt))
  const timerRef = useRef<NodeJS.Timeout | null>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  const denyButtonRef = useRef<HTMLButtonElement>(null)
  const deniedRef = useRef(false)

  const denyRef = useRef(onDeny)
  denyRef.current = onDeny

  useEffect(() => {
    timerRef.current = setInterval(() => {
      setCountdown(secondsUntil(expiresAt))
    }, 1000)

    return () => {
      if (timerRef.current) clearInterval(timerRef.current)
    }
  }, [expiresAt])

  useEffect(() => {
    if (countdown > 0 || deniedRef.current) return
    deniedRef.current = true
    denyRef.current()
  }, [countdown])

  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      onDeny()
    }

    document.addEventListener('keydown', handleEscape)
    return () => document.removeEventListener('keydown', handleEscape)
  }, [onDeny])

  useEffect(() => {
    const previousActive = document.activeElement as HTMLElement | null
    denyButtonRef.current?.focus()
    return () => {
      previousActive?.focus?.()
    }
  }, [])

  const handleCardKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Tab') {
      trapTab(dialogRef.current, e)
      return
    }

    // Deny stays one key, approve needs Ctrl/Cmd+Enter to avoid accidental release.
    if (e.key === 'n' || e.key === 'N' || e.key === 'd' || e.key === 'D') {
      e.preventDefault()
      onDeny()
      return
    }

    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault()
      onApprove('once')
    }
  }

  const delegating = toolName === 'delegate_code'

  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={`approval-${toolCallId}`}
        className="fixed inset-0 pointer-events-auto"
        style={{ zIndex: 'var(--layer-modal, 80)' }}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: DURATION.fast }}
      >
        <motion.div
          // Dims, never blurs: a blurred backdrop smeared her face (and the game behind a see-through window).
          className="absolute inset-0 bg-bg-deep/40"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={() => onDeny()}
          aria-hidden="true"
        />

        <div
          className={`pointer-events-none absolute flex flex-col ${anchor ? '' : 'justify-center'}`}
          style={columnPlacement(anchor)}
        >
          {/* Keeps the card under her chin while it fits, and gives the room up before any of its text is cut. */}
          {anchor && <div aria-hidden="true" style={{ flex: `0 9999 ${Math.max(0, anchor.top - EDGE)}px` }} />}
          <motion.div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="approval-title"
            className="pointer-events-auto flex min-h-0 flex-col rounded-2xl border border-border-subtle bg-bg-deep p-4 shadow-2xl"
            {...MOTION.dialog}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={handleCardKeyDown}
            tabIndex={-1}
          >
            <div className="flex shrink-0 items-center gap-2">
              <span className="text-warn" aria-hidden="true">
                <AlertTriangleIcon />
              </span>
              <h2 id="approval-title" className="font-semibold text-text-main text-sm">
                {t('shell.approval.title')}
              </h2>
            </div>

            <div data-testid="approval-body" className="mt-3 min-h-0 space-y-2 overflow-y-auto">
              {critical && (
                <p
                  role="alert"
                  className="rounded-lg border border-danger-rim bg-danger-soft px-3 py-2 text-xs font-semibold text-danger"
                >
                  {t('shell.approval.irreversible')}
                </p>
              )}
              {/* A delegated task already reads as plain words: it and the folder come first in a small window. */}
              {delegating && <DelegateSummary args={args} />}
              <ActionSummary requestId={toolCallId} />
              {!delegating && <ExactAction toolName={toolName} args={args} />}
            </div>

            <div className="mt-3 shrink-0">
              <div className="flex items-center justify-center gap-2 text-caption text-text-muted">
                <ApprovalCountdownRing remaining={countdown} total={TOOL_APPROVAL_COUNTDOWN_SECONDS} />
                <p role="timer" aria-live="polite" className="tabular-nums">
                  {t('shell.approval.autoDenyIn')} {countdown}s.
                </p>
              </div>
              <div className="mt-2 flex gap-3">
                <button
                  ref={denyButtonRef}
                  type="button"
                  onClick={() => onDeny()}
                  className="flex-1 px-3 py-2 rounded-lg bg-danger text-white text-sm font-bold transition-[filter,scale] duration-150 hover:brightness-110 active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-focus shadow-sm shadow-danger/25"
                >
                  {t('shell.approval.deny')}
                </button>
                <button
                  type="button"
                  onClick={() => onApprove('once')}
                  className="flex-1 px-3 py-2 rounded-lg border border-accent-rim text-accent text-sm font-semibold transition-[background-color,scale] duration-150 hover:bg-accent-soft active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                >
                  {t('shell.approval.once')}
                </button>
              </div>
              <LongerAnswers
                suggestAlways={suggestAlways}
                canDenyAlways={canDenyAlways}
                onApprove={onApprove}
                onDeny={onDeny}
              />
              <p className="mt-2 text-center text-caption text-text-subtle">{t('shell.approval.keys')}</p>
            </div>
          </motion.div>
        </div>
      </motion.div>
    </AnimatePresence>
  )
}
