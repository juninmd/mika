import { GlassCard, SectionDivider, StatTile, StatusPill } from '@mika/sdk-ui/settings'
import { DoorOpen, Hand, LogIn } from 'lucide-react'
import type { ReactNode } from 'react'
import { useI18n } from '../../../renderer/src/hooks/useI18n'
import { useMinecraftWorld, type WorldStatus } from './use-minecraft-world'

const FULL = 20
const LOW = 7
const BUTTON_CLASS =
  'inline-flex h-9 items-center justify-center gap-2 rounded-xl border border-border-subtle bg-surface-raise px-4 text-xs font-semibold text-text-main transition hover:border-border-strong hover:bg-surface-raise-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-not-allowed disabled:opacity-50'

function readable(id: string): string {
  return id.replaceAll('_', ' ')
}

function Facts({ status }: { status: WorldStatus }) {
  const { t } = useI18n()
  const bag = Object.entries(status.carrying)
  const distance =
    status.userDistance === null
      ? t('settings.minecraft.live.distanceUnknown')
      : t('settings.minecraft.live.distanceValue', { blocks: status.userDistance })
  return (
    <>
      <div className="mt-4 grid grid-cols-2 gap-4 md:grid-cols-5">
        <StatTile
          label={t('settings.minecraft.live.health')}
          value={`${status.health}/${FULL}`}
          tone={status.health <= LOW ? 'danger' : 'ok'}
        />
        <StatTile label={t('settings.minecraft.live.food')} value={`${status.food}/${FULL}`} />
        <StatTile
          label={t('settings.minecraft.live.task')}
          value={status.task ? readable(status.task) : t('settings.minecraft.live.idle')}
        />
        <StatTile label={t('settings.minecraft.live.distance')} value={distance} />
        <StatTile label={t('settings.minecraft.live.version')} value={status.version} />
      </div>
      <SectionDivider label={t('settings.minecraft.live.bag')} />
      {bag.length === 0 ? (
        <p className="text-xs text-text-muted">{t('settings.minecraft.live.bagEmpty')}</p>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {bag.map(([id, count]) => (
            <li
              key={id}
              className="rounded-lg border border-border-subtle bg-surface-raise px-2.5 py-1 text-caption text-text-main"
            >
              {readable(id)} <span className="font-semibold tabular-nums text-accent">×{count}</span>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

/** Where she is now, with the way in and the way out. */
export function WorldCard({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  const { t } = useI18n()
  const { status, busy, errorKey, act } = useMinecraftWorld(enabled)
  const label = status ? 'settings.minecraft.live.inWorld' : 'settings.minecraft.live.outside'

  return (
    <GlassCard span="full" hover={false}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1">{children}</div>
        <StatusPill
          variant={status ? 'ok' : 'inactive'}
          label={t(enabled ? label : 'settings.minecraft.live.off')}
          dot
        />
      </div>
      {enabled && (
        <div className="mt-4 border-t border-border-subtle pt-4">
          <div className="flex flex-wrap items-center gap-2">
            {status ? (
              <>
                <button
                  type="button"
                  className={BUTTON_CLASS}
                  disabled={busy !== null || !status.task}
                  onClick={() => void act('stop')}
                >
                  <Hand size={14} aria-hidden="true" />
                  {t('settings.minecraft.live.stop')}
                </button>
                <button
                  type="button"
                  className={BUTTON_CLASS}
                  disabled={busy !== null}
                  onClick={() => void act('leave')}
                >
                  <DoorOpen size={14} aria-hidden="true" />
                  {t('settings.minecraft.live.leave')}
                </button>
              </>
            ) : (
              <button type="button" className={BUTTON_CLASS} disabled={busy !== null} onClick={() => void act('join')}>
                <LogIn size={14} aria-hidden="true" />
                {t(busy === 'join' ? 'settings.minecraft.live.joining' : 'settings.minecraft.live.join')}
              </button>
            )}
          </div>
          {errorKey && (
            <p role="alert" className="mt-3 rounded-xl border border-warn-rim bg-warn-soft p-3 text-xs text-warn">
              {t(errorKey)}
            </p>
          )}
          {status && <Facts status={status} />}
        </div>
      )}
    </GlassCard>
  )
}
