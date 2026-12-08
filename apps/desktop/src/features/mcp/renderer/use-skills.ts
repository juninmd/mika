import type { SkillsListResponse } from '@mika/sdk/contracts'
import { toErrorMessage } from '@mika/sdk/utils/object'
import { useCallback, useEffect, useRef, useState } from 'react'
import { getElectronApi } from '../../../renderer/src/lib/shell-api'

export type SkillsState =
  | { status: 'loading' }
  | { status: 'failed'; error: string }
  | { status: 'ready'; data: SkillsListResponse }

const runtime = () => getElectronApi().runtime

/**
 * Skills da pasta do usuário + prompts dos servidores MCP. Relê quando a lista de servidores muda
 * (um servidor novo traz prompts novos) e quando a janela volta ao foco (o usuário acabou de criar
 * uma pasta no explorador de arquivos).
 */
export function useSkills() {
  const [state, setState] = useState<SkillsState>({ status: 'loading' })
  const [openError, setOpenError] = useState<string | null>(null)
  const mounted = useRef(true)

  const reload = useCallback(async () => {
    try {
      const data = await runtime().getSkills()
      if (mounted.current) setState({ status: 'ready', data })
    } catch (error) {
      if (mounted.current)
        setState((prev) => (prev.status === 'ready' ? prev : { status: 'failed', error: toErrorMessage(error) }))
    }
  }, [])

  useEffect(() => {
    mounted.current = true
    void reload()
    const unsubscribe = runtime().onMcpServersChanged(() => void reload())
    const onFocus = () => void reload()
    window.addEventListener('focus', onFocus)
    return () => {
      mounted.current = false
      unsubscribe()
      window.removeEventListener('focus', onFocus)
    }
  }, [reload])

  const openDir = useCallback(async () => {
    setOpenError(null)
    try {
      await runtime().openSkillsDir()
    } catch (error) {
      setOpenError(toErrorMessage(error))
    }
  }, [])

  return { state, openError, reload, openDir }
}
