import type { AcpModelInfo, AcpSessionMetadata } from '@mika/sdk/contracts'
import { AuroraField, GlassCard, GlassSelect, StatusPill } from '@mika/sdk-ui/settings'
import { FolderOpen, Play, Plus, RotateCcw, X } from 'lucide-react'
import { BTN } from '../../../features/mcp/renderer/mcp-ui'
import { useI18n } from '../../src/hooks/useI18n'
import { isLiveStatus } from '../../src/lib/acp-session-helpers'
import { AgentProbeResultView } from '../integrations/agent-probe-result'
import { basename, statusLabelKey, statusVariant } from './acp-view'
import type { AcpScreen } from './use-acp-screen'

type SelectOption = { value: string; label: string }
type SelectState = { options: SelectOption[]; value: string; disabled: boolean }

function modelChoices(screen: AcpScreen): AcpModelInfo[] {
  if (screen.activeSession) return screen.activeSession.models?.availableModels ?? []
  if (screen.probe.status !== 'ok') return []
  return screen.probe.result.availableModels ?? screen.probe.result.models?.availableModels ?? []
}

function modeChoices(screen: AcpScreen) {
  if (screen.activeSession) return screen.activeSession.modes?.availableModes ?? []
  if (screen.probe.status !== 'ok') return []
  return screen.probe.result.availableModes ?? screen.probe.result.modes?.availableModes ?? []
}

function choicesWithCurrent(
  base: SelectOption[],
  current: string,
  empty: SelectOption | null,
  notExposed: string,
): SelectOption[] {
  const result = [...base]
  if (current && !result.some((item) => item.value === current)) result.push({ value: current, label: current })
  if (result.length === 0) result.push({ value: '', label: notExposed })
  return empty ? [empty, ...result] : result
}

function configDisabledFor(screen: AcpScreen, active: AcpSessionMetadata | null): boolean {
  if (screen.busy) return true
  if (!active) return false
  if (!isLiveStatus(active.status)) return true
  return active.status === 'running' || active.status === 'cancelling' || active.status === 'awaiting_permission'
}

function currentOf(screen: AcpScreen, field: 'model' | 'mode'): string {
  if (!screen.activeSession) return field === 'model' ? screen.model : screen.mode
  return screen.activeSession[field] ?? ''
}

function modelState(screen: AcpScreen, t: ReturnType<typeof useI18n>['t']): SelectState {
  const active = screen.activeSession
  const current = currentOf(screen, 'model')
  const options = choicesWithCurrent(
    modelChoices(screen).map((item) => ({ value: item.id, label: item.name?.trim() || item.id })),
    current,
    active ? null : { value: '', label: t('settings.acp.header.modelDefault') },
    t('settings.acp.header.notExposed'),
  )
  return {
    options,
    value: current,
    disabled: configDisabledFor(screen, active) || (options.length <= 1 && !active),
  }
}

function modeState(screen: AcpScreen, t: ReturnType<typeof useI18n>['t']): SelectState {
  const active = screen.activeSession
  const current = currentOf(screen, 'mode')
  const options = choicesWithCurrent(
    modeChoices(screen).map((item) => ({ value: item.id, label: item.name?.trim() || item.id })),
    current,
    active ? null : { value: '', label: t('settings.acp.header.modeDefault') },
    t('settings.acp.header.notExposed'),
  )
  return {
    options,
    value: current,
    disabled: configDisabledFor(screen, active) || (options.length <= 1 && !active),
  }
}

function presetState(
  screen: AcpScreen,
  t: ReturnType<typeof useI18n>['t'],
  active: AcpSessionMetadata | null,
): SelectState {
  const options = [
    { value: '', label: t('settings.acp.header.presetNone') },
    ...screen.presets.map((item) => ({ value: item.id, label: item.label?.trim() || item.name || item.id })),
  ]
  return {
    options,
    value: active ? (active.preset ?? '') : screen.preset,
    disabled: configDisabledFor(screen, active) || options.length <= 1,
  }
}

function HeaderActions({ screen, active }: { screen: AcpScreen; active: AcpSessionMetadata | null }) {
  const { t } = useI18n()
  const live = active ? screen.isLive(active) : false
  const cancelable =
    active?.status === 'running' || active?.status === 'awaiting_permission' || active?.status === 'cancelling'
  if (!active) {
    return (
      <button
        type="button"
        data-testid="acp-create-session"
        className={BTN.primary}
        disabled={screen.busy || !screen.view?.acpAgents.length || !screen.cwd.trim()}
        onClick={() => void screen.createSession()}
      >
        <Plus size={13} aria-hidden="true" />
        {t(screen.busy ? 'settings.acp.create.creating' : 'settings.acp.create.button')}
      </button>
    )
  }
  return (
    <>
      {!live && (
        <button
          type="button"
          className={BTN.primary}
          disabled={screen.busy}
          onClick={() => void screen.resumeSession(active)}
        >
          <RotateCcw size={13} aria-hidden="true" />
          {t('settings.acp.sessions.resume')}
        </button>
      )}
      {cancelable && (
        <button
          type="button"
          data-testid="acp-cancel-session"
          className="inline-flex items-center gap-1.5 rounded-xl border border-danger-rim bg-danger-soft px-4 py-2 text-xs font-bold text-danger transition hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-50"
          disabled={screen.busy || active.status === 'cancelling'}
          onClick={() => void screen.cancelSession()}
        >
          <X size={13} aria-hidden="true" />
          {t('settings.acp.header.cancel')}
        </button>
      )}
      {live && (
        <button
          type="button"
          className={BTN.ghost}
          disabled={screen.busy}
          onClick={() => void screen.closeSession(active)}
        >
          <X size={13} aria-hidden="true" />
          {t('settings.acp.sessions.close')}
        </button>
      )}
    </>
  )
}

function ProjectPicker({ screen }: { screen: AcpScreen }) {
  const { t } = useI18n()
  const projects = screen.view?.acpProjects ?? []
  if (projects.length === 0) return null
  return (
    <div className="space-y-1">
      <p className="text-caption text-text-muted">{t('settings.acp.header.savedProjects')}</p>
      <div className="flex flex-wrap gap-2">
        {projects.map((project) => (
          <button
            key={project.cwd}
            type="button"
            className={BTN.ghost}
            title={project.cwd}
            disabled={screen.busy}
            onClick={() => screen.setCwd(project.cwd)}
          >
            <FolderOpen size={13} aria-hidden="true" />
            {basename(project.cwd)}
          </button>
        ))}
      </div>
    </div>
  )
}

function ProbeControl({ screen }: { screen: AcpScreen }) {
  const { t } = useI18n()
  return (
    <div className="flex items-end">
      <button
        type="button"
        className={BTN.ghost}
        disabled={screen.busy || screen.probe.status === 'loading' || !screen.agentId}
        onClick={() => void screen.probeAgent()}
      >
        <Play size={13} aria-hidden="true" />
        {t(
          screen.probe.status === 'loading'
            ? 'settings.integrations.agents.probe.testing'
            : 'settings.integrations.agents.probe.test',
        )}
      </button>
    </div>
  )
}

function ProbeOutcome({ screen }: { screen: AcpScreen }) {
  const { t } = useI18n()
  if (screen.probe.status === 'ok') return <AgentProbeResultView result={screen.probe.result} />
  if (screen.probe.status !== 'error') return null
  return (
    <p role="alert" className="rounded-lg border border-danger-rim bg-danger-soft px-3 py-2 text-caption text-danger">
      {screen.probe.error || t('settings.integrations.agents.probe.failed')}
    </p>
  )
}

function HeaderTitle({ active }: { active: AcpSessionMetadata | null }) {
  const { t } = useI18n()
  if (!active) {
    return (
      <>
        <h3 className="text-base font-bold text-text-main">{t('settings.acp.create.title')}</h3>
        <p className="mt-1 text-caption text-text-muted">{t('settings.acp.create.hint')}</p>
      </>
    )
  }
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="truncate text-base font-bold text-text-main">{active.agentName || active.agentId}</h3>
        <StatusPill variant={statusVariant(active.status)} dot label={t(statusLabelKey(active.status))} />
      </div>
      <code className="mt-1 block max-w-full truncate font-mono text-caption text-text-muted" title={active.cwd}>
        {active.cwd}
      </code>
    </>
  )
}

function HeaderSelects({ screen }: { screen: AcpScreen }) {
  const { t } = useI18n()
  const active = screen.activeSession
  const model = modelState(screen, t)
  const mode = modeState(screen, t)
  const preset = presetState(screen, t, active)
  const agentOptions = (screen.view?.acpAgents ?? []).map((item) => ({ value: item.id, label: item.name }))
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <GlassSelect
        label={t('settings.acp.header.harness')}
        options={agentOptions}
        value={active?.agentId ?? screen.agentId}
        onChange={screen.chooseAgent}
        disabled={Boolean(active) || screen.busy || agentOptions.length === 0}
        variant="dropdown"
      />
      <GlassSelect
        label={t('settings.acp.header.model')}
        options={model.options}
        value={model.value}
        onChange={screen.changeModel}
        disabled={model.disabled}
        variant="dropdown"
      />
      <GlassSelect
        label={t('settings.acp.header.mode')}
        options={mode.options}
        value={mode.value}
        onChange={screen.changeMode}
        disabled={mode.disabled}
        variant="dropdown"
      />
      <GlassSelect
        label={t('settings.acp.header.preset')}
        options={preset.options}
        value={preset.value}
        onChange={screen.changePreset}
        disabled={preset.disabled}
        variant="dropdown"
      />
      <div className="sm:col-span-2 lg:col-span-2">
        <AuroraField
          label={t('settings.acp.header.cwd')}
          value={active ? active.cwd : screen.cwd}
          onChange={screen.setCwd}
          disabled={Boolean(active) || screen.busy}
          placeholder={t('settings.acp.header.cwdPlaceholder')}
        />
      </div>
      {!active && <ProbeControl screen={screen} />}
    </div>
  )
}

export function AcpSessionHeader({ screen }: { screen: AcpScreen }) {
  const active = screen.activeSession
  return (
    <GlassCard hover={false} className="space-y-3 p-4" data-testid="acp-session-header">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <HeaderTitle active={active} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <HeaderActions screen={screen} active={active} />
        </div>
      </div>
      <HeaderSelects screen={screen} />
      {!active && <ProjectPicker screen={screen} />}
      {!active && <ProbeOutcome screen={screen} />}
    </GlassCard>
  )
}
