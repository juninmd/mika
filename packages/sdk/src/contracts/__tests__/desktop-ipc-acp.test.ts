import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { DESKTOP_ACP_COMMANDS, DESKTOP_ACP_ROUTES } from '../desktop-ipc'
import { acpPermissionRequestPayloadSchema, acpSessionUpdatePayloadSchema } from '../desktop-ipc-integrations-schemas'

const COMMANDS_RS = join(process.cwd(), 'apps/desktop/src-tauri/src/modules/integrations/acp/commands.rs')
const LIB_RS = join(process.cwd(), 'apps/desktop/src-tauri/src/lib.rs')

describe('ACP Tauri commands ↔ TypeScript contracts', () => {
  it('every route command exists in Rust and is registered in generate_handler', () => {
    const commands = readFileSync(COMMANDS_RS, 'utf8')
    const lib = readFileSync(LIB_RS, 'utf8')
    const names = new Set(Object.values(DESKTOP_ACP_COMMANDS))
    expect(names.size).toBe(12)
    for (const name of names) {
      expect(commands).toContain(`pub async fn ${name}(`)
      expect(lib).toContain(`acp::commands::${name}`)
    }
    for (const route of Object.values(DESKTOP_ACP_ROUTES)) {
      expect(names.has(route.command as (typeof DESKTOP_ACP_COMMANDS)[keyof typeof DESKTOP_ACP_COMMANDS])).toBe(true)
    }
  })

  it('probe request/result schemas accept the Rust camelCase payloads', () => {
    expect(
      DESKTOP_ACP_ROUTES.probeAgent.requestSchema.parse({
        agentId: 'claude',
        cwd: '/tmp/project',
        model: 'opus',
        timeoutSeconds: 45,
      }),
    ).toMatchObject({ agentId: 'claude', model: 'opus', timeoutSeconds: 45 })
    const result = DESKTOP_ACP_ROUTES.probeAgent.responseSchema.parse({
      ok: true,
      agentId: 'claude',
      agentName: 'Claude Code',
      name: 'Mock ACP',
      version: '1.2.3',
      protocolVersion: 1,
      capabilities: { loadSession: true },
      loadSession: true,
      resumeSession: false,
      models: { availableModels: [{ id: 'sonnet', name: 'Sonnet' }], currentModelId: 'sonnet' },
      modes: { availableModes: [{ id: 'code', name: 'Code' }], currentModeId: 'code' },
      configOptions: [{ id: 'model', currentValue: 'sonnet', options: [{ value: 'sonnet', name: 'Sonnet' }] }],
      latencyMs: 12,
    })
    expect(result.ok).toBe(true)
    expect(result.loadSession).toBe(true)
    expect(result.models?.availableModels?.[0]?.id).toBe('sonnet')
  })

  it('session list/create/resume/prompt/set-config/cancel/close schemas match the manager payloads', () => {
    const meta = {
      id: 'acp-1',
      acpSessionId: 's-1',
      agentId: 'claude',
      agentName: 'Claude Code',
      cwd: '/tmp/project',
      model: 'sonnet',
      mode: 'code',
      preset: null,
      status: 'ready',
      createdAt: 1,
      updatedAt: 2,
      capabilities: { loadSession: true },
      models: { availableModels: [], currentModelId: null },
      modes: { availableModes: [], currentModeId: null },
      configOptions: [],
      historySummary: { eventCount: 0, messageChars: 0, planSteps: 0 },
      resumable: true,
    }
    expect(DESKTOP_ACP_ROUTES.sessionList.responseSchema.parse({ sessions: [meta] }).sessions).toHaveLength(1)
    expect(
      DESKTOP_ACP_ROUTES.sessionCreate.requestSchema.parse({
        agentId: 'claude',
        cwd: '/tmp/project',
        model: 'opus',
        preset: 'fast',
      }).cwd,
    ).toBe('/tmp/project')
    expect(DESKTOP_ACP_ROUTES.sessionResume.requestSchema.parse({ sessionId: 'acp-1' }).sessionId).toBe('acp-1')
    expect(DESKTOP_ACP_ROUTES.sessionPrompt.requestSchema.parse({ sessionId: 'acp-1', text: 'fix it' }).text).toBe(
      'fix it',
    )
    expect(DESKTOP_ACP_ROUTES.sessionPrompt.requestSchema.safeParse({ sessionId: 'acp-1', text: '   ' }).success).toBe(
      false,
    )
    expect(
      DESKTOP_ACP_ROUTES.sessionSetConfig.requestSchema.parse({
        sessionId: 'acp-1',
        model: 'opus',
        configOption: { configId: 'reasoning', value: 'high' },
      }).configOption?.value,
    ).toBe('high')
    expect(DESKTOP_ACP_ROUTES.sessionCancel.requestSchema.parse({ sessionId: 'acp-1' }).sessionId).toBe('acp-1')
    expect(DESKTOP_ACP_ROUTES.sessionClose.requestSchema.parse({ sessionId: 'acp-1' }).sessionId).toBe('acp-1')
    expect(
      DESKTOP_ACP_ROUTES.sessionPrompt.responseSchema.parse({
        sessionId: 'acp-1',
        acpSessionId: 's-1',
        agentId: 'claude',
        agentName: 'Claude Code',
        stopReason: 'end_turn',
        text: 'done',
        cancelled: false,
        durationMs: 25,
      }).text,
    ).toBe('done')
  })

  it('permission response and streaming/status event schemas keep the exact harness options', () => {
    expect(
      DESKTOP_ACP_ROUTES.permissionResponse.requestSchema.parse({ requestId: 'req-1', optionId: 'allow_once' }),
    ).toEqual({ requestId: 'req-1', optionId: 'allow_once' })
    expect(DESKTOP_ACP_ROUTES.permissionResponse.requestSchema.parse({ requestId: 'req-1', cancelled: true })).toEqual({
      requestId: 'req-1',
      cancelled: true,
    })
    const permissionPayload = {
      requestId: 'req-1',
      sessionId: 'acp-1',
      acpSessionId: 's-1',
      agentId: 'claude',
      agentName: 'Claude Code',
      title: 'Run command',
      kind: 'execute',
      arguments: { cmd: 'ls' },
      diff: [{ type: 'diff', path: 'a.txt', oldText: 'a', newText: 'b' }],
      toolCall: { toolCallId: 'tc1' },
      options: [
        { optionId: 'allow_once', name: 'Allow once', kind: 'allow_once' },
        { optionId: 'reject_once', name: 'Reject', kind: 'reject_once' },
      ],
      createdAt: 1,
    }
    expect(acpPermissionRequestPayloadSchema.parse(permissionPayload).options).toHaveLength(2)
    const update = acpSessionUpdatePayloadSchema.parse({
      kind: 'status',
      status: 'running',
      sessionId: 'acp-1',
      acpSessionId: 's-1',
      agentId: 'claude',
      agentName: 'Claude Code',
      timestamp: 1,
      model: 'sonnet',
      update: { sessionUpdate: 'status', status: 'running' },
    })
    expect(update.kind).toBe('status')
  })
})
