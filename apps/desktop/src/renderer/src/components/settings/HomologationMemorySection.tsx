import type { DesktopMemoryUsage } from '@mika/sdk/contracts'
import { Cpu, RefreshCw } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useI18n } from '../../hooks/useI18n'
import { getElectronApi } from '../../lib/shell-api'
import { GlassSection, StatTile, StatusPill } from './ds'

const REFRESH_MS = 5000

type Kind = DesktopMemoryUsage['processes'][number]['kind']

const KIND_KEYS = {
  backend: 'settings.memoryUsage.kindBackend',
  'webview-renderer': 'settings.memoryUsage.kindWebviewRenderer',
  'webview-gpu': 'settings.memoryUsage.kindWebviewGpu',
  'webview-utility': 'settings.memoryUsage.kindWebviewUtility',
  'webview-manager': 'settings.memoryUsage.kindWebviewManager',
  'webview-other': 'settings.memoryUsage.kindWebviewOther',
  child: 'settings.memoryUsage.kindChild',
} as const satisfies Record<Kind, string>

const MODEL_KEYS = {
  whisper: 'settings.memoryUsage.modelWhisper',
  nemotron: 'settings.memoryUsage.modelNemotron',
  parakeet: 'settings.memoryUsage.modelParakeet',
  supertonic: 'settings.memoryUsage.modelSupertonic',
  pocket: 'settings.memoryUsage.modelPocket',
  kokoro: 'settings.memoryUsage.modelKokoro',
  embedder: 'settings.memoryUsage.modelEmbedder',
  vad: 'settings.memoryUsage.modelVad',
  'smart-turn': 'settings.memoryUsage.modelSmartTurn',
} as const

function formatMb(mb: number): string {
  return mb >= 1024 ? `${(mb / 1024).toFixed(2)} GB` : `${mb} MB`
}

function formatIdle(seconds: number): string {
  return seconds >= 60 ? `${Math.floor(seconds / 60)} min` : `${seconds} s`
}

/** Polls while mounted: the number is only useful live, next to what the user is doing. */
function useMemoryUsage() {
  const [usage, setUsage] = useState<DesktopMemoryUsage | null>(null)
  const [failed, setFailed] = useState(false)
  const refresh = useCallback(() => {
    getElectronApi()
      .runtime.getMemoryUsage()
      .then((next) => {
        setUsage(next)
        setFailed(false)
      })
      .catch(() => setFailed(true))
  }, [])
  useEffect(() => {
    refresh()
    const timer = setInterval(refresh, REFRESH_MS)
    return () => clearInterval(timer)
  }, [refresh])
  return { usage, failed, refresh }
}

export function HomologationMemorySection() {
  const { t } = useI18n()
  const { usage, failed, refresh } = useMemoryUsage()
  const unload = usage?.unloadAfterSeconds
  return (
    <GlassSection
      title={t('settings.memoryUsage.title')}
      icon={Cpu}
      badge={usage ? formatMb(usage.totalMB) : undefined}
      actions={
        <button
          type="button"
          onClick={refresh}
          className="inline-flex h-8 items-center gap-2 rounded-lg border border-border-subtle px-3 text-xs font-semibold text-text-muted transition hover:text-text-main active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          <RefreshCw size={12} aria-hidden="true" />
          {t('settings.memoryUsage.refresh')}
        </button>
      }
    >
      <p className="mb-4 text-xs text-text-muted">{t('settings.memoryUsage.description')}</p>
      {failed && (
        <p role="alert" className="mb-4 text-xs text-danger">
          {t('settings.memoryUsage.loadError')}
        </p>
      )}
      {usage && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <StatTile label={t('settings.memoryUsage.totalLabel')} value={formatMb(usage.totalMB)} tone="neutral" />
            <StatTile
              label={t('settings.memoryUsage.machineLabel')
                .replace('{{used}}', String(usage.machine.usedMB))
                .replace('{{total}}', String(usage.machine.totalMB))}
              value={`${Math.round((usage.machine.usedMB / Math.max(1, usage.machine.totalMB)) * 100)}%`}
              tone="neutral"
            />
          </div>
          <ProcessTable usage={usage} />
          <section aria-label={t('settings.memoryUsage.modelsTitle')} className="space-y-2">
            <h4 className="text-caption font-semibold uppercase tracking-[0.12em] text-text-muted">
              {t('settings.memoryUsage.modelsTitle')}
            </h4>
            <p className="text-xs text-text-muted">
              {t('settings.memoryUsage.modelsDescription')}{' '}
              {unload == null
                ? t('settings.memoryUsage.unloadNever')
                : t('settings.memoryUsage.unloadAfter').replace('{{minutes}}', String(Math.round(unload / 60)))}
            </p>
            <ul className="grid grid-cols-1 gap-2 md:grid-cols-2">
              {usage.models.map((model) => (
                <li
                  key={model.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border-subtle bg-surface-raise/20 px-4 py-2 text-xs"
                >
                  <span className="text-text-main">
                    {model.id in MODEL_KEYS ? t(MODEL_KEYS[model.id as keyof typeof MODEL_KEYS]) : model.id}
                  </span>
                  <StatusPill
                    variant={model.loaded ? 'ok' : 'neutral'}
                    label={
                      model.loaded
                        ? model.idleSeconds == null
                          ? t('settings.memoryUsage.modelLoaded')
                          : `${t('settings.memoryUsage.modelLoaded')} · ${t('settings.memoryUsage.modelIdle').replace('{{time}}', formatIdle(model.idleSeconds))}`
                        : t('settings.memoryUsage.modelUnloaded')
                    }
                    dot
                  />
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </GlassSection>
  )
}

function ProcessTable({ usage }: { usage: DesktopMemoryUsage }) {
  const { t } = useI18n()
  const peak = Math.max(1, ...usage.processes.map((process) => process.memoryMB))
  return (
    <div className="overflow-hidden rounded-xl border border-border-subtle bg-surface-raise/20">
      <table className="w-full border-collapse text-left text-xs" aria-label={t('settings.memoryUsage.title')}>
        <thead>
          <tr className="border-b border-border-subtle bg-surface-raise">
            <th className="px-4 py-3 text-caption font-semibold text-text-muted">
              {t('settings.memoryUsage.colProcess')}
            </th>
            <th className="px-4 py-3 text-caption font-semibold text-text-muted">
              {t('settings.memoryUsage.colKind')}
            </th>
            <th className="px-4 py-3 text-right text-caption font-semibold text-text-muted">
              {t('settings.memoryUsage.colMemory')}
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border-subtle">
          {usage.processes.map((process) => (
            <tr key={process.pid}>
              <td className="px-4 py-2 text-text-main">
                {process.name} <span className="text-text-muted">({process.pid})</span>
              </td>
              <td className="px-4 py-2 text-text-muted">{t(KIND_KEYS[process.kind])}</td>
              <td className="px-4 py-2 text-right tabular-nums text-text-main">
                {formatMb(process.memoryMB)}
                <div className="ml-auto mt-1 h-1 w-24 overflow-hidden rounded-full bg-surface-raise">
                  <div className="h-full bg-accent" style={{ width: `${(process.memoryMB / peak) * 100}%` }} />
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
