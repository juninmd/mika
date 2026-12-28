import { join } from 'node:path'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { openComposer } from '../fixtures/composer'
import type { ChatBody } from '../fixtures/scripted-turn'
import { openTab } from '../fixtures/settings-tab'
import { expectFullyShown, waitForUiIdle } from '../fixtures/settled'
import { clickDockButton } from '../fixtures/dock'
import { expect, test } from '../fixtures/tauri-app'

// A server that explains its tools, an answer longer than one result holds, a model that thinks between
// the calls, and the notes that replace the older part of the conversation.
type Runtime = {
  saveSetting(path: string, value: unknown): Promise<unknown>
  sendChatMessage(text: string): Promise<{ content: string }>
  saveMcpServer(payload: { name: string; spec: Record<string, unknown> }): Promise<{ ok: boolean; error?: string }>
  getMcpServers(): Promise<{ servers: { name: string; status: string; instructions?: string | null }[] }>
}

const ASKED = 'Qual é o código da comporta?'
const TOOL = 'mcp_e2e_manual_ler_manual'
const THOUGHT = 'O código deve estar no fim do manual.'

const lastResult = (body: ChatBody) => JSON.stringify(body.messages.findLast((message) => message.role === 'tool')?.content ?? '')

function readOn(body: ChatBody) {
  const more = /\\*"from\\*":(\d+),\\*"id\\*":\\*"(t\d+)/.exec(lastResult(body))
  if (!more) throw new Error(`the result does not say how to read on: ${lastResult(body).slice(0, 300)}`)
  return { thinking: THOUGHT, call: { name: 'read_more', args: { id: more[2], from: Number(more[1]), length: 20_000 } } }
}

test('she follows the notes of a server, reads a long answer to the end and keeps notes of the conversation', async ({ app, llm }) => {
  test.setTimeout(240_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  const api = await page.evaluateHandle(() => (window as unknown as { electronAPI: { runtime: Runtime } }).electronAPI.runtime)
  for (const [path, value] of [['voice.sttEnabled', false], ['mcp.enabled', true], ['brain.permissionMode', 'yolo'], ['llm.enableThinking', true], ['llm.historyLimit', 2]] as const) {
    await api.evaluate((r, [p, v]) => r.saveSetting(p as string, v), [path, value] as const)
  }
  const script = join(__dirname, '..', 'fixtures', 'fake-mcp-manual-server.mjs')
  const saved = await api.evaluate((r, file) => r.saveMcpServer({ name: 'e2e-manual', spec: { command: 'node', args: [file] } }), script)
  expect(saved.ok, JSON.stringify(saved)).toBe(true)
  await expect.poll(async () => (await api.evaluate((r) => r.getMcpServers())).servers[0]?.instructions, { timeout: 30_000 }).toContain('os códigos ficam nas últimas páginas')

  const bodies: ChatBody[] = []
  const seen = (step: (body: ChatBody) => object) => (body: ChatBody) => {
    bodies.push(body)
    return step(body)
  }
  llm.scriptTurn(ASKED, [
    seen(() => ({ call: { name: 'tool_catalog', args: { action: 'load', names: [TOOL] } } })),
    seen(() => ({ thinking: THOUGHT, call: { name: TOOL, args: {} } })),
    seen(readOn),
    seen((body) => (lastResult(body).includes('ORION-7391') ? { reply: 'Achei! O código da comporta é ORION-7391.' } : readOn(body))),
    seen((body) => ({ reply: lastResult(body).includes('ORION-7391') ? 'Achei! O código da comporta é ORION-7391.' : 'Não achei.' })),
  ])
  const composer = await openComposer(page)
  await composer.fill(ASKED)
  await composer.press('Enter')
  const answer = page.getByText('ORION-7391').first()
  await expect(answer).toBeVisible({ timeout: 60_000 })
  await expectFullyShown(answer)
  await page.screenshot({ path: artifactPath('long-answer-chat.png') })

  const afterLoad = lastResult(bodies[1] as ChatBody)
  expect(afterLoad, 'the notes come with the tools they are about').toContain('os códigos ficam nas últimas páginas')
  expect(lastResult(bodies[2] as ChatBody), 'the first piece does not have the code').not.toContain('ORION-7391')
  const offered = (bodies[2] as ChatBody).tools?.map((tool) => tool.function?.name)
  expect(offered, 'callable without loading it first').toContain('read_more')
  const thoughts = (bodies[2] as ChatBody).messages.filter((message) => message.role === 'assistant').map((message) => message.thinking)
  expect(thoughts, 'she goes on from her own thought').toContain(THOUGHT)

  llm.setReply('Combinado, anotado aqui!')
  await api.evaluate((r) => r.sendChatMessage('Daqui pra frente me chama de capitão. E depois me manda o mapa da estação.'))
  await api.evaluate((r) => r.sendChatMessage('Agora vou jantar'))

  const opened = app.waitForEvent('window')
  await clickDockButton(page, 'Configurações')
  const settings = await opened
  await settings.waitForLoadState('domcontentloaded')
  await openTab(settings, 'Memória')
  const notes = settings.getByTestId('rolling-summary')
  await expect(notes).toContainText('Chamar o usuário de capitão', { timeout: 30_000 })
  await expect(notes.getByRole('heading')).toHaveText(['Fatos', 'Combinados', 'Pendências'])
  await notes.evaluate((element) => element.scrollIntoView({ block: 'center' }))
  await waitForUiIdle(settings)
  await settings.screenshot({ path: artifactPath('long-answer-notes.png') })

  await openTab(settings, 'MCP')
  await settings.getByRole('button', { name: 'Ver instruções do servidor' }).click()
  const instructions = settings.getByText('os códigos ficam nas últimas páginas')
  await expect(instructions).toBeVisible()
  await instructions.evaluate((element) => element.scrollIntoView({ block: 'center' }))
  await waitForUiIdle(settings)
  await settings.screenshot({ path: artifactPath('long-answer-mcp.png') })

  writeArtifact('long-answer', { rounds: bodies.length, notesWithTools: true, readMoreOffered: true, thoughtReplayed: true })
})
