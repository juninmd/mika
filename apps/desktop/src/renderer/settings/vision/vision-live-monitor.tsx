import { toDisplayError } from '@mika/sdk-ui'
import { GlassSection } from '@mika/sdk-ui/settings'
import { Eye, RefreshCw, Trash2 } from 'lucide-react'
import { useI18n } from '../../src/hooks/useI18n'
import { useUIStore } from '../../src/store/useUIStore'
import { useObservationFeed, useRelativeTimeTick, useVisionRefresh } from './use-vision-monitor'
import { LatestObservation, VisionStatusBar } from './vision-monitor-observation'
import { EmptyObservation, ObservationHistory, VisionSignalGrid } from './vision-monitor-signals'
import { useVisionMonitorStore } from './vision-monitor-store'
import { VisionWatchLine } from './vision-watch-line'

export function VisionLiveMonitor({ canCapture, blockedReason }: { canCapture: boolean; blockedReason?: string }) {
  const { t } = useI18n()
  const { observations, lastAt, clear } = useVisionMonitorStore()
  const active = useObservationFeed()
  useRelativeTimeTick(lastAt)
  const { refreshing, error, refresh } = useVisionRefresh(t)
  const latest = observations[0]
  const clearMonitor = () =>
    clear().catch((err) =>
      useUIStore.getState().addNotification('error', toDisplayError(err, t('settings.vision.monitor.clearError'))),
    )

  return (
    <GlassSection
      title={t('settings.vision.panel.liveMonitorTitle')}
      icon={Eye}
      badge="Live"
      description={t('settings.vision.panel.liveMonitorDescription')}
      collapsible={Boolean(latest)}
      actions={
        <RefreshButton
          label={t(refreshing ? 'settings.vision.monitor.refreshing' : 'settings.vision.monitor.refresh')}
          refreshing={refreshing}
          disabled={!canCapture}
          onClick={() => void refresh()}
        />
      }
      pinned={
        <div className="space-y-3">
          <VisionStatusBar active={active} hasObservations={Boolean(latest)} totalCount={observations.length} t={t} />
          {canCapture && <VisionWatchLine t={t} />}
          {error && (
            <p
              role="alert"
              className="rounded-lg border border-danger-rim bg-danger-soft px-3 py-2 text-caption text-danger"
            >
              {error}
            </p>
          )}
          {latest ? (
            <LatestObservation observation={latest} active={active} t={t} />
          ) : (
            <EmptyObservation t={t} blockedReason={blockedReason} />
          )}
        </div>
      }
    >
      {latest && (
        <div className="space-y-3">
          <VisionSignalGrid observation={latest} t={t} />
          <ObservationHistory observations={observations.slice(1)} t={t} />
          <button
            type="button"
            onClick={() => void clearMonitor()}
            className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-caption font-medium text-text-muted transition-colors hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            <Trash2 size={13} aria-hidden="true" />
            {t('settings.vision.monitor.clear')}
          </button>
        </div>
      )}
    </GlassSection>
  )
}

function RefreshButton({
  label,
  refreshing,
  disabled,
  onClick,
}: {
  label: string
  refreshing: boolean
  disabled: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || refreshing}
      aria-busy={refreshing}
      className="inline-flex items-center gap-1.5 rounded-lg border border-accent-rim bg-accent-soft px-3 py-1.5 text-caption font-medium text-accent transition-colors hover:bg-accent/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-50"
    >
      <RefreshCw size={13} aria-hidden="true" className={refreshing ? 'animate-spin' : ''} />
      {label}
    </button>
  )
}
