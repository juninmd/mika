import type { AcpSessionMetadata } from '@mika/sdk/contracts'
import type { Translate } from '../../src/hooks/useI18n'
import { isLiveStatus } from '../../src/lib/acp-session-helpers'
import { isWorkingStatus } from './acp-view'
import type { AcpScreen } from './use-acp-screen'

type SelectOption = { value: string; label: string }
export type SelectState = { options: SelectOption[]; value: string; disabled: boolean }
type Choice = { id: string; name?: string | null }
type Field = 'model' | 'mode'

const DEFAULT_LABEL = { model: 'settings.acp.header.modelDefault', mode: 'settings.acp.header.modeDefault' } as const

function modelChoices(screen: AcpScreen): Choice[] {
  if (screen.activeSession) return screen.activeSession.models?.availableModels ?? []
  if (screen.probe.status !== 'ok') return []
  return screen.probe.result.availableModels ?? screen.probe.result.models?.availableModels ?? []
}

function modeChoices(screen: AcpScreen): Choice[] {
  if (screen.activeSession) return screen.activeSession.modes?.availableModes ?? []
  if (screen.probe.status !== 'ok') return []
  return screen.probe.result.availableModes ?? screen.probe.result.modes?.availableModes ?? []
}

function isLocked(screen: AcpScreen, active: AcpSessionMetadata | null): boolean {
  if (screen.busy) return true
  if (!active) return false
  return !isLiveStatus(active.status) || isWorkingStatus(active.status)
}

export function configState(screen: AcpScreen, field: Field, t: Translate): SelectState {
  const active = screen.activeSession
  const value = (active ? active[field] : screen[field]) ?? ''
  const choices = field === 'model' ? modelChoices(screen) : modeChoices(screen)
  const options = choices.map((item) => ({ value: item.id, label: item.name?.trim() || item.id }))
  if (value && !options.some((item) => item.value === value)) options.push({ value, label: value })
  if (!active) options.unshift({ value: '', label: t(DEFAULT_LABEL[field]) })
  else if (options.length === 0) options.push({ value: '', label: t('settings.acp.header.notExposed') })
  return { options, value, disabled: isLocked(screen, active) || (options.length <= 1 && !active) }
}

export function presetState(screen: AcpScreen, t: Translate): SelectState {
  const active = screen.activeSession
  const options = [
    { value: '', label: t('settings.acp.header.presetNone') },
    ...screen.presets.map((item) => ({ value: item.id, label: item.label?.trim() || item.name || item.id })),
  ]
  return { options, value: (active ? active.preset : screen.preset) ?? '', disabled: isLocked(screen, active) }
}
