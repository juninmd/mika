import { ShieldAlert } from 'lucide-react'
import { useI18n } from '../../hooks/useI18n'
import { ConfirmButton, GlassCard, StatusPill } from './ds'

export const YOLO_PATH = 'brain.yoloMode'

type YoloModeCardProps = {
  active: boolean
  onSave: (path: string, value: unknown) => Promise<void>
}

/** Global "never ask" switch. Turning it on takes a second, explicit confirmation; turning it off does not. */
export function YoloModeCard({ active, onSave }: YoloModeCardProps) {
  const { t } = useI18n()
  const title = t('settings.permissions.yolo.title')
  return (
    <GlassCard>
      <div role={active ? 'status' : undefined} className="flex flex-wrap items-center gap-4">
        <ShieldAlert className={active ? 'text-danger' : 'text-text-muted'} size={22} aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.12em] text-text-main">
            {title}
            {active && <StatusPill variant="error" label={t('settings.permissions.yolo.active')} dot />}
          </p>
          <p className="text-caption text-text-muted">{t('settings.permissions.yolo.description')}</p>
          <p className="mt-1 text-caption text-warn">{t('settings.permissions.yolo.warning')}</p>
        </div>
        {active ? (
          <button
            type="button"
            onClick={() => void onSave(YOLO_PATH, false)}
            className="rounded-lg border border-accent-rim bg-accent-soft px-3 py-2 text-xs font-semibold text-accent hover:bg-accent/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            {t('settings.permissions.yolo.disable')}
          </button>
        ) : (
          <ConfirmButton
            label={t('settings.permissions.yolo.enable')}
            confirmLabel={t('settings.permissions.yolo.confirm')}
            ariaLabel={title}
            icon={ShieldAlert}
            onConfirm={() => void onSave(YOLO_PATH, true)}
          />
        )}
      </div>
    </GlassCard>
  )
}
