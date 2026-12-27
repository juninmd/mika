import type { AgentPluginsInspectResponse, AgentPluginsListResponse } from '@mika/sdk/contracts'
import { toErrorMessage } from '@mika/sdk/utils/object'
import { useCallback, useEffect, useRef, useState } from 'react'
import { getElectronApi } from '../../../renderer/src/lib/shell-api'

export type InspectedAgentPlugin = Extract<AgentPluginsInspectResponse, { ok: true }>
type Listing = Extract<AgentPluginsListResponse, { ok: true }>
type Busy = 'idle' | 'picking' | 'inspecting' | 'installing' | 'changing'

const runtime = () => getElectronApi().runtime

/** Erro de negócio do backend (`ok: false`) vira exceção: quem chama mostra a mensagem num lugar só. */
async function expectOk<R extends { ok: boolean }>(call: Promise<R>): Promise<Extract<R, { ok: true }>> {
  const result = await call
  if (!result.ok) throw new Error((result as unknown as { error: string }).error)
  return result as Extract<R, { ok: true }>
}

/** Agent Plugins: ver um pacote, instalar a cópia vista, ligar, desligar e remover. */
export function useAgentPlugins() {
  const [listing, setListing] = useState<Listing | null>(null)
  const [inspected, setInspected] = useState<InspectedAgentPlugin | null>(null)
  const [busy, setBusy] = useState<Busy>('idle')
  const [error, setError] = useState<string | null>(null)
  const [installedTitle, setInstalledTitle] = useState<string | null>(null)
  const mounted = useRef(true)

  const reload = useCallback(async () => {
    try {
      const data = await expectOk(runtime().getAgentPlugins())
      if (mounted.current) setListing(data)
    } catch (err) {
      if (mounted.current) setError(toErrorMessage(err))
    }
  }, [])

  useEffect(() => {
    mounted.current = true
    const refresh = () => void reload()
    refresh()
    // Servidor que conectou ou caiu avisa; uma falha de hook acontece na outra janela, na conversa.
    const unsubscribe = runtime().onMcpServersChanged(refresh)
    window.addEventListener('focus', refresh)
    return () => {
      mounted.current = false
      unsubscribe()
      window.removeEventListener('focus', refresh)
    }
  }, [reload])

  const run = useCallback(async (kind: Busy, task: () => Promise<void>) => {
    setBusy(kind)
    setError(null)
    setInstalledTitle(null)
    try {
      await task()
    } catch (err) {
      if (mounted.current) setError(toErrorMessage(err))
    } finally {
      if (mounted.current) setBusy('idle')
    }
  }, [])

  const inspect = useCallback(
    (source: string) =>
      run('inspecting', async () => {
        setInspected(null)
        setInspected(await expectOk(runtime().inspectAgentPlugin({ source: source.trim() })))
      }),
    [run],
  )

  const pickFolder = useCallback(
    (onPick: (folder: string) => void) =>
      run('picking', async () => {
        const folder = await runtime().pickAcpFolder({})
        if (folder) onPick(folder)
      }),
    [run],
  )

  const install = useCallback(
    () =>
      run('installing', async () => {
        if (!inspected) return
        // O bilhete vale uma vez: com erro ou não, esta prévia acabou.
        setInspected(null)
        // Uma atualização que falha deixa a versão anterior desligada: a lista precisa mostrar isso.
        await expectOk(runtime().installAgentPlugin({ ticket: inspected.ticket })).finally(reload)
        setInstalledTitle(inspected.plugin.title)
      }),
    [inspected, reload, run],
  )

  const toggle = useCallback(
    (name: string, enabled: boolean) =>
      run('changing', async () => {
        await expectOk(runtime().toggleAgentPlugin({ name, enabled }))
        await reload()
      }),
    [reload, run],
  )

  const remove = useCallback(
    (name: string) =>
      run('changing', async () => {
        await expectOk(runtime().removeAgentPlugin({ name }))
        await reload()
      }),
    [reload, run],
  )

  return { listing, inspected, busy, error, installedTitle, inspect, pickFolder, install, toggle, remove }
}
