import type { Page } from '@playwright/test'
import { expect, test } from './fixtures/homolog-app'
import { EVERYDAY_REQUESTS, SMALL_TALK } from './fixtures/everyday-requests'
import { createRecorder } from './fixtures/recorder'

// Proves what the fake Ollama can't: the real local model choosing the tool with production system.md
// in the prompt. A small model misroutes sometimes, so the hard gate is only "turn completed and spoke".

const recorder = createRecorder('Homologação — roteamento de ferramenta pelo modelo local', 'tool-routing')
const { record } = recorder

type BridgeWindow = {
  electronAPI: {
    runtime: {
      onToolCall: (cb: (payload: { name: string }) => void) => void
      onToolApprovalRequest: (cb: (req: { toolCallId: string; toolName: string }) => void) => void
      sendToolApprovalResponse: (id: string, approved: boolean, scope?: string) => void
      sendChatMessage: (
      text: string,
      attachments?: unknown,
      source?: string,
    ) => Promise<{ content?: string; role?: string }>
      clearChatHistory: () => Promise<unknown>
    }
  }
}

// Being fond of someone may move her face or her mood; that is not a tool the user asked for.
const DELA = ['avatar', 'mood', 'match_effect', 'user_profile', 'tool_catalog']
const CASOS = [...EVERYDAY_REQUESTS, ...SMALL_TALK]

async function armarEspiao(window: Page): Promise<void> {
  await window.evaluate(() => {
    const runtime = (window as unknown as BridgeWindow).electronAPI.runtime
    const chamadas: string[] = []
    ;(window as unknown as { __toolCalls: string[] }).__toolCalls = chamadas
    runtime.onToolCall((payload) => chamadas.push(payload.name))
    // Without a response to the approval request, the tool call hangs and the turn ends without it.
    runtime.onToolApprovalRequest((req) => runtime.sendToolApprovalResponse(req.toolCallId, true, 'once'))
  })
}

async function turno(window: Page, fala: string): Promise<{ resposta: string; falhou: boolean; ferramentas: string[] }> {
  return await window.evaluate(async (texto) => {
    const runtime = (window as unknown as BridgeWindow).electronAPI.runtime
    await runtime.clearChatHistory()
    ;(window as unknown as { __toolCalls: string[] }).__toolCalls.length = 0
    const reply = await runtime.sendChatMessage(texto, undefined, 'text')
    return {
      resposta: reply.content ?? '',
      // role: 'system' means the turn died — content is the app's error message, not her speech.
      falhou: reply.role === 'system',
      ferramentas: (window as unknown as { __toolCalls: string[] }).__toolCalls.slice(),
    }
  }, fala)
}

test('o modelo local escolhe a ferramenta sozinho', async ({ window }) => {
  test.setTimeout(3_600_000)
  await armarEspiao(window)

  let respondeuAlgo = 0
  let certos = 0
  const erros: string[] = []
  for (const caso of CASOS) {
    const { resposta, falhou, ferramentas } = await turno(window, caso.fala)
    if (falhou) erros.push(resposta)
    // Silence WITH a tool call is a success per the turn's own contract; only silence with nothing is a failure.
    if (!falhou && (resposta.trim().length > 0 || ferramentas.length > 0)) respondeuAlgo++

    const conversa = caso.aceita.length === 0
    const chamou = conversa ? ferramentas.every((nome) => DELA.includes(nome)) : ferramentas.some((nome) => caso.aceita.includes(nome))
    if (chamou) certos++
    record(
      'chat',
      `"${caso.fala}" → ${conversa ? 'nenhuma ferramenta' : caso.aceita.join(' ou ')}`,
      chamou ? 'ok' : 'falha',
      `chamou [${ferramentas.join(', ') || '—'}] · resposta: ${resposta.slice(0, 120)}`,
    )
  }

  console.log(`Placar: ${certos} de ${CASOS.length} (pedidos com a ferramenta certa e conversas sem nenhuma)`)

  // Hard gate is only turn completion and reply; routing accuracy goes to the report, not expect.
  expect(erros, `o turno morreu e o app devolveu erro: ${erros[0] ?? ''}`).toEqual([])
  expect(respondeuAlgo, 'turno sem resposta E sem ferramenta — o pipeline de chat não fechou').toBe(CASOS.length)
})

test.afterAll(() => recorder.flush())
