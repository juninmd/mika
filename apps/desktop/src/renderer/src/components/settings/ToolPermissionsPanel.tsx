import { Ban, Repeat2, ShieldCheck, Trash2, Undo2 } from 'lucide-react'
import { useCallback, useState } from 'react'
import { useI18n } from '../../hooks/useI18n'
import {
  AuroraField,
  ConfirmButton,
  EmptyState,
  GlassCard,
  GlassSection,
  GlassToggle,
  PageHero,
  StatTile,
  StatusPill,
} from './ds'
import { configBool, configStrArray } from './settings-utils'
import {
  ALLOW_PATH,
  DENY_PATH,
  type FrequentApproval,
  frequentApprovals,
  GRANT_TIMES_PATH,
  ONCE_PATH,
  onceCountsWithout,
  readPermissions,
  type ToolPermission,
  timesWith,
  timesWithout,
} from './tool-permissions'
import { YoloModeCard } from './YoloModeCard'

type PanelProps = {
  config: Record<string, unknown>
  onSave: (path: string, value: unknown) => Promise<void>
}

function PermissionRow({
  permission,
  removeLabel,
  onRemove,
}: {
  permission: ToolPermission
  removeLabel: string
  onRemove: () => void
}) {
  const { t, locale } = useI18n()
  const scope = permission.target ?? (permission.action ? t('settings.permissions.anyTarget') : undefined)
  return (
    <li className="flex flex-wrap items-center gap-3 border-b border-border-subtle py-3 last:border-b-0">
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-text-main">
          {permission.tool}
          {permission.action && <span className="font-normal text-text-muted"> · {permission.action}</span>}
        </p>
        <p className="truncate text-caption text-text-muted">
          {[
            scope,
            permission.decidedAt
              ? t('settings.permissions.since', { date: new Date(permission.decidedAt).toLocaleDateString(locale) })
              : undefined,
          ]
            .filter(Boolean)
            .join(' · ') || t('settings.permissions.wholeTool')}
        </p>
      </div>
      <ConfirmButton
        label={removeLabel}
        ariaLabel={`${removeLabel}: ${permission.key}`}
        icon={Undo2}
        onConfirm={onRemove}
      />
    </li>
  )
}

/** Where every "Permitir sempre" / "Negar sempre" answer lives, and where it is taken back. */
function FrequentRow({ entry, onAllow }: { entry: FrequentApproval; onAllow: () => void }) {
  const { t } = useI18n()
  return (
    <li className="flex flex-wrap items-center gap-3 border-b border-border-subtle py-3 last:border-b-0">
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-text-main">
          {entry.tool}
          {entry.action && <span className="font-normal text-text-muted"> · {entry.action}</span>}
        </p>
        <p className="truncate text-caption text-text-muted">
          {[entry.target, t('settings.permissions.frequent.times', { count: entry.count })].filter(Boolean).join(' · ')}
        </p>
      </div>
      <button
        type="button"
        onClick={onAllow}
        aria-label={`${t('shell.approval.always')}: ${entry.key}`}
        className="rounded-lg border border-accent-rim bg-accent-soft px-3 py-2 text-xs font-semibold text-accent hover:bg-accent/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
      >
        {t('shell.approval.always')}
      </button>
    </li>
  )
}

export function ToolPermissionsPanel({ config, onSave }: PanelProps) {
  const { t } = useI18n()
  const [manualKey, setManualKey] = useState('')
  const yolo = configBool(config, 'brain.yoloMode', false)
  const asking = configBool(config, 'brain.approveRiskyTools', true)
  const allowed = readPermissions(config, ALLOW_PATH)
  const denied = readPermissions(config, DENY_PATH)
  const frequent = frequentApprovals(config)

  const remove = useCallback(
    async (path: string, keys: string[]) => {
      const drop = new Set(keys)
      await onSave(
        path,
        configStrArray(config, path).filter((key) => !drop.has(key)),
      )
      await onSave(GRANT_TIMES_PATH, timesWithout(config, keys))
    },
    [config, onSave],
  )

  const allowAlways = async (key: string) => {
    await onSave(ALLOW_PATH, [...configStrArray(config, ALLOW_PATH), key])
    await onSave(GRANT_TIMES_PATH, timesWith(config, key, Date.now()))
    await onSave(ONCE_PATH, onceCountsWithout(config, key))
  }

  const addManual = async () => {
    // Backend keys are lowercase (`tool:action:target`); a typed `Desktop:Launch` would never match.
    const key = manualKey.trim().toLowerCase()
    const current = configStrArray(config, ALLOW_PATH)
    if (key && !current.includes(key)) await onSave(ALLOW_PATH, [...current, key])
    setManualKey('')
  }

  return (
    <div className="space-y-6">
      <PageHero
        icon={ShieldCheck}
        title={t('settings.permissions.title')}
        description={t('settings.permissions.description')}
        pills={
          <StatusPill
            variant={yolo ? 'error' : asking ? 'ok' : 'warn'}
            label={t(
              yolo
                ? 'settings.permissions.yolo.active'
                : asking
                  ? 'settings.permissions.hero.asking'
                  : 'settings.permissions.hero.notAsking',
            )}
            dot
          />
        }
        aside={
          <>
            <StatTile label={t('settings.permissions.hero.allowed')} value={String(allowed.length)} />
            <StatTile label={t('settings.permissions.hero.denied')} value={String(denied.length)} />
          </>
        }
      />

      <YoloModeCard active={yolo} onSave={onSave} />

      <GlassCard>
        <GlassToggle
          label={t('settings.memory.config.approveRiskyTools.label')}
          description={t('settings.memory.config.approveRiskyTools.description')}
          configPath="brain.approveRiskyTools"
          value={asking}
          onSave={onSave}
        />
      </GlassCard>

      {frequent.length > 0 && (
        <GlassSection
          title={t('settings.permissions.frequent.title')}
          icon={Repeat2}
          description={t('settings.permissions.frequent.description')}
        >
          <ul aria-label={t('settings.permissions.frequent.title')}>
            {frequent.map((entry) => (
              <FrequentRow key={entry.key} entry={entry} onAllow={() => void allowAlways(entry.key)} />
            ))}
          </ul>
        </GlassSection>
      )}

      <GlassSection
        title={t('settings.permissions.allowed.title')}
        icon={ShieldCheck}
        description={t('settings.permissions.allowed.description')}
      >
        {allowed.length === 0 ? (
          <EmptyState
            icon={ShieldCheck}
            title={t('settings.permissions.allowed.empty')}
            hint={t('settings.permissions.allowed.emptyHint')}
          />
        ) : (
          <ul aria-label={t('settings.permissions.allowed.title')}>
            {allowed.map((permission) => (
              <PermissionRow
                key={permission.key}
                permission={permission}
                removeLabel={t('settings.permissions.revoke')}
                onRemove={() => void remove(ALLOW_PATH, [permission.key])}
              />
            ))}
          </ul>
        )}
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <div className="min-w-0 flex-1">
            <AuroraField
              label={t('settings.permissions.manual.label')}
              value={manualKey}
              onChange={setManualKey}
              placeholder={t('settings.permissions.manual.placeholder')}
              onSubmit={() => void addManual()}
            />
          </div>
          {allowed.length > 0 && (
            <ConfirmButton
              label={t('settings.permissions.revokeAll')}
              ariaLabel={t('settings.permissions.revokeAll')}
              icon={Trash2}
              onConfirm={() =>
                void remove(
                  ALLOW_PATH,
                  allowed.map((p) => p.key),
                )
              }
            />
          )}
        </div>
      </GlassSection>

      <GlassSection
        title={t('settings.permissions.denied.title')}
        icon={Ban}
        description={t('settings.permissions.denied.description')}
      >
        {denied.length === 0 ? (
          <EmptyState icon={Ban} title={t('settings.permissions.denied.empty')} />
        ) : (
          <ul aria-label={t('settings.permissions.denied.title')}>
            {denied.map((permission) => (
              <PermissionRow
                key={permission.key}
                permission={permission}
                removeLabel={t('settings.permissions.unblock')}
                onRemove={() => void remove(DENY_PATH, [permission.key])}
              />
            ))}
          </ul>
        )}
      </GlassSection>
    </div>
  )
}
