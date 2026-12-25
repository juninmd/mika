import type { AcpPreset, AcpProbeResult, AcpSessionMetadata, AcpSetSessionConfigRequest } from '@mika/sdk/contracts'
import { toErrorMessage } from '@mika/sdk/utils/object'
import { useCallback, useEffect, useState } from 'react'
import { useAcpEventBridge } from '../../src/hooks/useAcpEventBridge'
import {
  canPrompt,
  isDelegatedSession,
  isLiveStatus,
  normalizeAcpStatus,
  sessionTitle,
} from '../../src/lib/acp-session-helpers'
import { rendererLog } from '../../src/lib/renderer-logger'
import { getElectronApi } from '../../src/lib/shell-api'
import { useAcpStore } from '../../src/store/useAcpStore'
import { useIntegrations } from '../integrations/use-integrations'
import { isWorkingStatus } from './acp-view'
import { useAcpHistory } from './use-acp-history'
import { useAcpPrompt } from './use-acp-prompt'
import { useAcpQueue } from './use-acp-queue'
import { useFolderPicker } from './use-folder-picker'

export type AcpProbeState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ok'; result: AcpProbeResult }
  | { status: 'error'; error: string }

const MAX_FOLDERS = 6
const CANCELABLE = new Set(['running', 'awaiting_permission', 'cancelling'])
const isLive = (session: AcpSessionMetadata) =>
  !isDelegatedSession(session) && isLiveStatus(normalizeAcpStatus(session.status))
const runtime = () => getElectronApi().runtime

export function useAcpScreen() {
  useAcpEventBridge()
  const { view, error: integrationsError, busy: integrationsBusy } = useIntegrations()
  const sessions = useAcpStore((state) => state.sessions)
  const activeSessionId = useAcpStore((state) => state.activeSessionId)
  const timelines = useAcpStore((state) => state.timelines)
  const setSessions = useAcpStore((state) => state.setSessions)
  const upsertSession = useAcpStore((state) => state.upsertSession)
  const selectSession = useAcpStore((state) => state.selectSession)

  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [draft, setDraft] = useState('')
  const [typedCwd, setCwd] = useState<string | null>(null)
  const [agentId, setAgentId] = useState('')
  const [model, setModel] = useState('')
  const [mode, setMode] = useState('')
  const [preset, setPreset] = useState('')
  const [probe, setProbe] = useState<AcpProbeState>({ status: 'idle' })

  const known = [...(view?.acpProjects ?? []).map((item) => item.cwd), ...sessions.map((item) => item.cwd ?? '')]
  const folders = [...new Set(known.filter(Boolean))].slice(0, MAX_FOLDERS)
  const cwd = typedCwd ?? folders[0] ?? ''
  const folderPicker = useFolderPicker(cwd, setCwd, setError)
  const activeSession = sessions.find((session) => session.id === activeSessionId) ?? null
  const loadHistory = useAcpHistory(activeSession)

  useEffect(() => {
    if (!view || agentId) return
    const fallback = view.acpDefaultAgent || view.acpAgents[0]?.id || ''
    if (!fallback) return
    const agent = view.acpAgents.find((item) => item.id === fallback)
    setAgentId(fallback)
    setModel(agent?.defaultModel ?? '')
    setMode(agent?.defaultMode ?? '')
    setPreset(agent?.defaultPreset ?? '')
  }, [view, agentId])

  const refreshSessions = useCallback(async () => {
    try {
      const result = await runtime().listAcpSessions()
      setSessions(result.sessions)
    } catch (reason) {
      setError(toErrorMessage(reason))
    }
  }, [setSessions])

  useEffect(() => {
    void refreshSessions()
  }, [refreshSessions])

  const perform = useCallback(async (task: () => Promise<void>) => {
    setBusy(true)
    setError(null)
    try {
      await task()
      return true
    } catch (reason) {
      rendererLog.warn('[ACP] action failed', reason)
      setError(toErrorMessage(reason))
      return false
    } finally {
      setBusy(false)
    }
  }, [])

  const chooseAgent = useCallback(
    (nextId: string) => {
      setAgentId(nextId)
      setProbe({ status: 'idle' })
      const agent = view?.acpAgents.find((item) => item.id === nextId)
      setModel(agent?.defaultModel ?? '')
      setMode(agent?.defaultMode ?? '')
      setPreset(agent?.defaultPreset ?? '')
    },
    [view],
  )

  const resumeSession = useCallback(
    (session: AcpSessionMetadata) =>
      perform(async () => {
        const meta = await runtime().resumeAcpSession({ sessionId: session.id })
        upsertSession(meta, true)
        // The agent may have sent the conversation again, now complete.
        await loadHistory(session.id)
      }),
    [perform, upsertSession, loadHistory],
  )

  const closeSession = useCallback(
    (session: AcpSessionMetadata) =>
      perform(async () => {
        const meta = await runtime().closeAcpSession(session.id)
        upsertSession(meta)
        useAcpStore.getState().dropSessionPermissions(session.id)
        if (useAcpStore.getState().activeSessionId === session.id) selectSession(null)
      }),
    [perform, upsertSession, selectSession],
  )

  const cancelSession = useCallback(() => {
    if (!activeSession) return Promise.resolve(false)
    return perform(async () => {
      await runtime().cancelAcpSession(activeSession.id)
      upsertSession({ ...activeSession, status: 'cancelling' })
      useAcpStore.getState().dropSessionPermissions(activeSession.id)
    })
  }, [activeSession, perform, upsertSession])

  const setConfig = useCallback(
    (patch: Omit<AcpSetSessionConfigRequest, 'sessionId'>) =>
      perform(async () => {
        if (!activeSession) return
        const meta = await runtime().setAcpSessionConfig({ sessionId: activeSession.id, ...patch })
        upsertSession(meta)
      }),
    [activeSession, perform, upsertSession],
  )

  const changeModel = useCallback(
    (value: string) => {
      if (!activeSession) return setModel(value)
      if (!value || value === activeSession.model) return
      void setConfig({ model: value })
    },
    [activeSession, setConfig],
  )

  const changeMode = useCallback(
    (value: string) => {
      if (!activeSession) return setMode(value)
      if (!value || value === activeSession.mode) return
      void setConfig({ mode: value })
    },
    [activeSession, setConfig],
  )

  const changePreset = useCallback(
    (value: string) => {
      const agent = view?.acpAgents.find((item) => item.id === (activeSession?.agentId ?? agentId))
      const chosen: AcpPreset | undefined = agent?.presets?.find((item) => item.id === value)
      if (!activeSession) {
        setPreset(value)
        if (chosen?.model) setModel(chosen.model)
        if (chosen?.mode) setMode(chosen.mode)
        return
      }
      const next = { ...activeSession, preset: value || null }
      if (chosen?.model || chosen?.mode) {
        void perform(async () => {
          const meta = await runtime().setAcpSessionConfig({
            sessionId: activeSession.id,
            ...(chosen.model ? { model: chosen.model } : {}),
            ...(chosen.mode ? { mode: chosen.mode } : {}),
          })
          upsertSession({ ...meta, preset: value || null })
        })
        return
      }
      upsertSession(next)
    },
    [view, activeSession, agentId, perform, upsertSession],
  )

  const promptSession = useAcpPrompt((reason, text) => {
    setError(toErrorMessage(reason))
    setDraft((current) => current || text)
  })
  const { queued, enqueue, takeQueued } = useAcpQueue(sessions, activeSession?.id, promptSession)
  const isDelegatedActive = activeSession ? isDelegatedSession(activeSession) : false
  const canQueue = isWorkingStatus(activeSession?.status) && !isDelegatedActive

  const editQueued = (index: number) => {
    const text = takeQueued(index)
    if (text) setDraft((current) => [text, current.trim()].filter(Boolean).join('\n\n'))
  }

  /** Sends the draft, creating the session first on the start screen. The text comes back if it could not be sent. */
  const submitDraft = async () => {
    const text = draft.trim()
    if (!text) return
    setError(null)
    if (activeSession) {
      setDraft('')
      if (canQueue) return enqueue(activeSession.id, text)
      return promptSession(activeSession.id, text)
    }
    let created: AcpSessionMetadata | undefined
    await perform(async () => {
      created = await runtime().createAcpSession({
        cwd: cwd.trim(),
        agentId: agentId || undefined,
        model: model.trim() || undefined,
        mode: mode.trim() || undefined,
        preset: preset.trim() || undefined,
      })
      upsertSession(created, true)
    })
    if (!created) return
    setDraft('')
    await promptSession(created.id, text)
  }

  const probeAgent = useCallback(async () => {
    if (!agentId) return
    setProbe({ status: 'loading' })
    try {
      const result = await runtime().probeAcpAgent({
        agentId,
        cwd: cwd.trim() || undefined,
        preset: preset.trim() || undefined,
      })
      setProbe(result.ok ? { status: 'ok', result } : { status: 'error', error: result.error ?? '' })
    } catch (reason) {
      setProbe({ status: 'error', error: toErrorMessage(reason) })
    }
  }, [agentId, cwd, preset])

  const selectedAgent = view?.acpAgents.find((item) => item.id === (activeSession?.agentId ?? agentId))
  const presets = selectedAgent?.presets ?? []
  const canPromptActive = Boolean(activeSession) && !isDelegatedActive && canPrompt(activeSession?.status)

  return {
    view,
    integrationsError,
    integrationsBusy,
    sessions,
    activeSession,
    timeline: activeSession ? (timelines[activeSession.id] ?? []) : [],
    error,
    busy,
    draft,
    setDraft,
    folders,
    cwd,
    setCwd,
    folderPicker,
    agentId,
    chooseAgent,
    model,
    mode,
    preset,
    changeModel,
    changeMode,
    changePreset,
    presets,
    probe,
    probeAgent,
    resumeSession,
    closeSession,
    cancelSession,
    submitDraft,
    queued,
    takeQueued,
    editQueued,
    canQueue,
    selectSession,
    isLive,
    titleOf: (session: AcpSessionMetadata) => sessionTitle(session, timelines[session.id]),
    isDelegatedActive,
    canPromptActive,
    canCancelActive: Boolean(activeSession) && !isDelegatedActive && CANCELABLE.has(activeSession?.status ?? ''),
    /** No request can reach this session: it was closed, lost its process, or belongs to `delegate_code`. */
    isClosedActive: Boolean(activeSession) && !canPromptActive && !canQueue,
  }
}

export type AcpScreen = ReturnType<typeof useAcpScreen>
