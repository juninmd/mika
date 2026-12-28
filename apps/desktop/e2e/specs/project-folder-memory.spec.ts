import { execFileSync } from 'node:child_process'
import { mkdirSync, realpathSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import type { ElectronShellApi } from '../../src/shared/electron-api-types'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { agentStatuses, sendChat, setUpCodeAgent } from '../fixtures/code-agent'
import { clickDockButton } from '../fixtures/dock'
import { outgoingSystem } from '../fixtures/outgoing-prompt'
import { expect, test } from '../fixtures/tauri-app'

type Bridge = Window & { electronAPI: ElectronShellApi }

// Mika had already worked in a project and still asked where its folder was. A folder a coding agent
// worked in, and a repository the user wrote in the chat, must reach every later conversation.
const send = (page: Page, text: string) =>
  page.evaluate((content) => (window as unknown as Bridge).electronAPI.runtime.sendChatMessage(content), text)

const knownFacts = (page: Page) =>
  page.evaluate(async () =>
    JSON.stringify(
      await (window as unknown as Bridge).electronAPI.runtime.executeTool('memory_console', { action: 'facts', limit: 20 }),
    ),
  )

test('a project folder used once is known in a later conversation and listed in the memory panel', async ({ app, llm }) => {
  test.setTimeout(240_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  const used = await setUpCodeAgent(page, 100)
  const written = join(test.info().outputDir, 'loja-virtual')
  mkdirSync(written, { recursive: true })
  execFileSync('git', ['init', '--quiet', written])

  await sendChat(page, `HOMOLOGA_DELEGAR_CODIGO ${used}`)
  const card = page.getByRole('dialog', { name: 'Confirme antes de continuar' })
  await card.getByRole('button', { name: 'Permitir', exact: true }).click({ timeout: 30_000 })
  await expect.poll(() => agentStatuses(page), { timeout: 60_000 }).toContain('completed')
  await send(page, `o repositório da loja fica em ${written}, tá?`)
  await expect.poll(() => knownFacts(page), { timeout: 60_000 }).toContain('loja-virtual')

  await page.evaluate(() => (window as unknown as Bridge).electronAPI.runtime.clearChatHistory())
  const question = 'corrige o botão do projeto pra mim?'
  await send(page, question)
  const [, section = ''] = outgoingSystem(llm, question).split("## The user's project folders")
  expect(section).toContain(`- projeto: ${realpathSync(used)}\n`)
  expect(section).toContain(`- loja-virtual: ${realpathSync(written)}\n`)

  const opened = page.context().waitForEvent('page')
  await clickDockButton(page, 'Configurações')
  const settings = await opened
  await settings.waitForLoadState('domcontentloaded')
  await settings.getByLabel('Abrir paleta de comandos').click()
  await settings.getByLabel('Buscar configurações').fill('Memória')
  await settings.keyboard.press('Enter')
  const review = settings.getByTestId('memory-review')
  await review.scrollIntoViewIfNeeded()
  await expect(review).toContainText(`Projeto projeto: ${realpathSync(used)}`)
  await expect(review).toContainText(`Projeto loja-virtual: ${realpathSync(written)}`)
  await settings.screenshot({ path: artifactPath('project-folder-memory.png') })
  writeArtifact('project-folder-memory', { rememberedFrom: ['delegate_code', 'chat'], inLaterPrompt: true, inMemoryPanel: true })
})
