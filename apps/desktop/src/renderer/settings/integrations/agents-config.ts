import type { AcpAgent, AcpDetectedAgent, AcpPreset, AcpProbeResult } from '@mika/sdk/contracts'

export type EnvRowDraft = { id: string; key: string; value: string; existing: boolean }

export type PresetDraft = {
  localId: string
  originalId: string | null
  id: string
  name: string
  label: string
  model: string
  mode: string
  args: string
  envRows: EnvRowDraft[]
}

export type AgentDraft = {
  id: string
  name: string
  command: string
  args: string
  defaultModel: string
  defaultMode: string
  defaultPreset: string
  timeoutSeconds: string
  envAllowlist: string
  envRows: EnvRowDraft[]
  presets: PresetDraft[]
}

export function splitArgs(value: string): string[] {
  const args: string[] = []
  let current = ''
  let quote: '"' | "'" | null = null
  for (const char of value.trim()) {
    if (quote) {
      if (char === quote) quote = null
      else current += char
      continue
    }
    if (char === '"' || char === "'") {
      quote = char
      continue
    }
    if (/\s/.test(char)) {
      if (current) args.push(current)
      current = ''
      continue
    }
    current += char
  }
  if (current) args.push(current)
  return args
}

export function formatArgs(args: readonly string[] | undefined): string {
  return (args ?? []).map((arg) => (/\s/.test(arg) ? `"${arg.replaceAll('"', '\\"')}"` : arg)).join(' ')
}

export function parseAllowlist(value: string): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  for (const token of value
    .split(/[\s,]+/)
    .map((item) => item.trim())
    .filter(Boolean)) {
    if (seen.has(token)) continue
    seen.add(token)
    result.push(token)
  }
  return result
}

export function parseTimeout(value: string): number | null {
  const trimmed = value.trim()
  if (!trimmed) return null
  const parsed = Number(trimmed)
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 86_400) return null
  return parsed
}

let rowSequence = 0
function nextRowId(prefix: string): string {
  rowSequence += 1
  return `${prefix}-${Date.now()}-${rowSequence}`
}

export function emptyEnvRow(): EnvRowDraft {
  return { id: nextRowId('env-new'), key: '', value: '', existing: false }
}

export function envRowsFromKeys(keys: readonly string[] | undefined): EnvRowDraft[] {
  return (keys ?? []).map((key) => ({ id: `env-existing-${key}`, key, value: '', existing: true }))
}

export function envMapFromRows(rows: readonly EnvRowDraft[]): Record<string, string> {
  const env: Record<string, string> = {}
  for (const row of rows) {
    const key = row.key.trim()
    const value = row.value
    if (!key || !value) continue
    env[key] = value
  }
  return env
}

export function slugId(value: string, fallback: string): string {
  const slug = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40)
  return slug || fallback
}

export function presetToDraft(preset: AcpPreset): PresetDraft {
  return {
    localId: nextRowId('preset'),
    originalId: preset.id,
    id: preset.id,
    name: preset.name,
    label: preset.label ?? '',
    model: preset.model ?? '',
    mode: preset.mode ?? '',
    args: formatArgs(preset.args),
    envRows: envRowsFromKeys(preset.envKeys),
  }
}

export function agentToDraft(agent: AcpAgent): AgentDraft {
  return {
    id: agent.id,
    name: agent.name,
    command: agent.command,
    args: formatArgs(agent.args),
    defaultModel: agent.defaultModel ?? '',
    defaultMode: agent.defaultMode ?? '',
    defaultPreset: agent.defaultPreset ?? '',
    timeoutSeconds: agent.timeoutSeconds == null ? '' : String(agent.timeoutSeconds),
    envAllowlist: (agent.envAllowlist ?? []).join(', '),
    envRows: envRowsFromKeys(agent.envKeys),
    presets: (agent.presets ?? []).map(presetToDraft),
  }
}

function presetFromDraft(draft: PresetDraft, index: number): AcpPreset {
  const id = slugId(draft.id || draft.name, `preset-${index + 1}`)
  return {
    id,
    name: draft.name.trim() || id,
    ...(draft.label.trim() ? { label: draft.label.trim() } : {}),
    ...(draft.model.trim() ? { model: draft.model.trim() } : {}),
    ...(draft.mode.trim() ? { mode: draft.mode.trim() } : {}),
    args: splitArgs(draft.args),
    env: envMapFromRows(draft.envRows),
  }
}

export function draftToAgent(draft: AgentDraft, original: AcpAgent): AcpAgent {
  const timeoutSeconds = parseTimeout(draft.timeoutSeconds)
  const allowlist = parseAllowlist(draft.envAllowlist)
  return {
    id: original.id,
    name: draft.name.trim() || original.name,
    command: draft.command.trim() || original.command,
    args: splitArgs(draft.args),
    ...(draft.defaultModel.trim() ? { defaultModel: draft.defaultModel.trim() } : { defaultModel: null }),
    ...(draft.defaultMode.trim() ? { defaultMode: draft.defaultMode.trim() } : { defaultMode: null }),
    ...(draft.defaultPreset.trim() ? { defaultPreset: draft.defaultPreset.trim() } : { defaultPreset: null }),
    timeoutSeconds,
    ...(allowlist.length ? { envAllowlist: allowlist } : { envAllowlist: null }),
    env: envMapFromRows(draft.envRows),
    presets: draft.presets.map(presetFromDraft),
  }
}

export type AgentChoice = { value: string; label: string }

/** Modelos ou modos do agente: a lista dedicada do ACP ou, sem ela, a `configOption` da categoria. */
export function probeChoices(result: AcpProbeResult, kind: 'model' | 'mode'): AgentChoice[] {
  const listed =
    kind === 'model'
      ? (result.availableModels ?? result.models?.availableModels)
      : (result.availableModes ?? result.modes?.availableModes)
  if (listed?.length) return listed.map((item) => ({ value: item.id, label: item.name?.trim() || item.id }))
  const option = result.configOptions?.find((item) => item.category === kind || item.id === kind)
  return (option?.options ?? []).flatMap((choice) =>
    typeof choice.value === 'string' ? [{ value: choice.value, label: choice.name?.trim() || choice.value }] : [],
  )
}

export function detectedToAgent(detected: AcpDetectedAgent): AcpAgent {
  const { id, name, command, args, envAllowlist } = detected
  return { id, name, command, args, envAllowlist: envAllowlist.length ? envAllowlist : null }
}
