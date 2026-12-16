import type { ExtensionsInspectResponse, InstalledExtension } from '@mika/sdk/contracts'
import { toErrorMessage } from '@mika/sdk/utils/object'
import { useCallback, useEffect, useRef, useState } from 'react'
import { getElectronApi } from '../../../renderer/src/lib/shell-api'

export type InspectedExtension = Extract<ExtensionsInspectResponse, { ok: true }>

type Busy = 'idle' | 'inspecting' | 'installing' | 'removing'

const runtime = () => getElectronApi().runtime

/** Contribuições que já nascem marcadas: todas que a Mika sabe instalar. */
export function defaultSelection(inspected: InspectedExtension): string[] {
  return inspected.manifest.contributions.filter((c) => c.installable).map((c) => c.id)
}

/**
 * Extensões da comunidade: ler o manifesto de um repo, instalar o MESMO commit lido e listar o que
 * já está instalado. Erro de negócio do backend (`ok: false`) vira mensagem na tela.
 */
export function useExtensions() {
  const [installed, setInstalled] = useState<InstalledExtension[] | null>(null)
  const [inspected, setInspected] = useState<InspectedExtension | null>(null)
  const [selected, setSelected] = useState<string[]>([])
  const [busy, setBusy] = useState<Busy>('idle')
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string[] | null>(null)
  const mounted = useRef(true)

  const reload = useCallback(async () => {
    try {
      const data = await runtime().getExtensions()
      if (mounted.current) setInstalled(data.extensions)
    } catch (err) {
      if (mounted.current) setError(toErrorMessage(err))
    }
  }, [])

  useEffect(() => {
    mounted.current = true
    void reload()
    return () => {
      mounted.current = false
    }
  }, [reload])

  const run = useCallback(async (kind: Busy, task: () => Promise<void>) => {
    setBusy(kind)
    setError(null)
    try {
      await task()
    } catch (err) {
      setError(toErrorMessage(err))
    } finally {
      if (mounted.current) setBusy('idle')
    }
  }, [])

  const inspect = useCallback(
    (source: string) =>
      run('inspecting', async () => {
        setInspected(null)
        setNotice(null)
        const result = await runtime().inspectExtension({ source: source.trim() })
        if (!result.ok) throw new Error(result.error)
        setInspected(result)
        setSelected(defaultSelection(result))
      }),
    [run],
  )

  const install = useCallback(
    () =>
      run('installing', async () => {
        if (!inspected) return
        const result = await runtime().installExtension({
          source: inspected.source,
          sha: inspected.sha,
          contributions: selected,
        })
        if (!result.ok) throw new Error(result.error)
        setInspected(null)
        setNotice(result.servers)
        await reload()
      }),
    [inspected, selected, reload, run],
  )

  const remove = useCallback(
    (id: string) =>
      run('removing', async () => {
        const result = await runtime().removeExtension({ id })
        if (!result.ok) throw new Error(result.error)
        await reload()
      }),
    [reload, run],
  )

  const toggle = useCallback((id: string, on: boolean) => {
    setSelected((prev) => (on ? [...new Set([...prev, id])] : prev.filter((x) => x !== id)))
  }, [])

  return { installed, inspected, selected, busy, error, notice, inspect, install, remove, toggle }
}
