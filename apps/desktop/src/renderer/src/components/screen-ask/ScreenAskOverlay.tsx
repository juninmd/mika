import { MOTION } from '@mika/sdk-ui/settings'
import { motion } from 'framer-motion'
import { Crop, EyeOff, Maximize, Send, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useI18n } from '../../hooks/useI18n'
import { useScreenAskStore } from '../../store/useScreenAskStore'
import { trapTab } from '../tool-approval-focus'
import { type DrawMode, ScreenAskCanvas } from './ScreenAskCanvas'

const BTN =
  'inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-caption transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-50'
const BTN_OFF = `${BTN} border-border-subtle bg-surface-raise/60 text-text-main hover:border-accent-rim`
const BTN_ON = `${BTN} border-accent-rim bg-accent-soft text-accent`

function ModeBar({ mode, setMode }: { mode: DrawMode; setMode: (m: DrawMode) => void }) {
  const { t } = useI18n()
  const s = useScreenAskStore()
  return (
    <div className="flex flex-wrap gap-2">
      <button
        type="button"
        aria-pressed={mode === 'crop'}
        className={mode === 'crop' ? BTN_ON : BTN_OFF}
        onClick={() => setMode('crop')}
      >
        <Crop size={13} aria-hidden="true" />
        {t('shell.screenAsk.modeCrop')}
      </button>
      <button
        type="button"
        aria-pressed={mode === 'redact'}
        className={mode === 'redact' ? BTN_ON : BTN_OFF}
        onClick={() => setMode('redact')}
      >
        <EyeOff size={13} aria-hidden="true" />
        {t('shell.screenAsk.modeRedact')}
      </button>
      <button type="button" className={BTN_OFF} disabled={!s.crop} onClick={() => s.setCrop(null)}>
        <Maximize size={13} aria-hidden="true" />
        {t('shell.screenAsk.wholeScreen')}
      </button>
      <button type="button" className={BTN_OFF} disabled={s.redactions.length === 0} onClick={s.clearRedactions}>
        {t('shell.screenAsk.clearRedactions')}
      </button>
    </div>
  )
}

function QuestionForm() {
  const { t } = useI18n()
  const { phase, ask } = useScreenAskStore()
  const [question, setQuestion] = useState('')
  const busy = phase === 'asking'
  return (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        if (question.trim()) void ask(question.trim())
      }}
    >
      <input
        // biome-ignore lint/a11y/noAutofocus: the dialog opens to ask a question; focus goes to the field.
        autoFocus
        value={question}
        maxLength={500}
        disabled={busy}
        onChange={(e) => setQuestion(e.target.value)}
        placeholder={t('shell.screenAsk.placeholder')}
        aria-label={t('shell.screenAsk.placeholder')}
        className="min-w-0 flex-1 rounded-xl border border-border-subtle bg-bg-deep/60 px-3 py-2 text-sm text-text-main placeholder:text-text-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
      />
      <button type="submit" className={BTN_ON} disabled={busy || !question.trim()}>
        <Send size={13} aria-hidden="true" />
        {t(busy ? 'shell.screenAsk.asking' : 'shell.screenAsk.send')}
      </button>
    </form>
  )
}

/** Recorte + tarjas + pergunta. Só o recorte tarjado sai da máquina; a resposta vem pela Mika. */
export function ScreenAskOverlay() {
  const { t } = useI18n()
  const s = useScreenAskStore()
  const [mode, setMode] = useState<DrawMode>('crop')
  const dialog = useRef<HTMLDivElement>(null)
  const open = s.phase !== 'closed'

  useEffect(() => {
    if (open) setMode('crop')
  }, [open])

  if (!open) return null
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
    >
      <div className="absolute inset-0 bg-bg-deep/70" aria-hidden="true" onClick={s.close} />
      <motion.div
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="screen-ask-title"
        data-testid="screen-ask-dialog"
        className="relative flex max-h-full w-[min(64rem,100%)] flex-col gap-3 overflow-y-auto rounded-2xl border border-border-subtle bg-bg-deep p-5 shadow-2xl"
        {...MOTION.dialog}
        onKeyDown={(e) => {
          if (e.key === 'Escape') s.close()
          trapTab(dialog.current, e)
        }}
      >
        <div className="flex items-center gap-2">
          <h2 id="screen-ask-title" className="flex-1 text-sm font-bold uppercase tracking-[0.12em] text-text-main">
            {t('shell.screenAsk.title')}
          </h2>
          <button type="button" className={BTN_OFF} onClick={s.close} aria-label={t('shell.screenAsk.close')}>
            <X size={13} aria-hidden="true" />
          </button>
        </div>
        <p className="text-caption text-text-muted">{t('shell.screenAsk.hint')}</p>
        {s.phase === 'capturing' && <p className="text-caption text-text-muted">{t('shell.screenAsk.capturing')}</p>}
        {s.capture && (
          <>
            <ModeBar mode={mode} setMode={setMode} />
            <div className="flex justify-center">
              <ScreenAskCanvas
                preview={s.capture.preview}
                alt={t('shell.screenAsk.previewAlt')}
                mode={mode}
                crop={s.crop}
                redactions={s.redactions}
                onCrop={s.setCrop}
                onRedact={s.addRedaction}
              />
            </div>
            {s.phase !== 'answered' && <QuestionForm />}
          </>
        )}
        {s.error && (
          <p
            role="alert"
            className="rounded-xl border border-danger-rim bg-danger-soft px-3 py-2 text-caption text-danger"
          >
            {s.error}
          </p>
        )}
        {s.answer && (
          <p
            className="whitespace-pre-wrap rounded-xl border border-accent-rim bg-accent-soft px-3 py-2 text-sm text-text-main"
            data-testid="screen-ask-answer"
          >
            {s.answer}
          </p>
        )}
      </motion.div>
    </div>
  )
}
