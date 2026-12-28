import type { Page } from '@playwright/test'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { clickDockButton } from '../fixtures/dock'
import { expect, test } from '../fixtures/tauri-app'

// Configurações > Memória shows what she thought before each reply, one accordion row per reply. The
// reasoning travels the real path: Ollama's `thinking` field, turn loop, `memory_console`, screen.

const THOUGHT =
  'Ele perguntou do chefe do Elden Ring de novo.\nJá falei de sangramento ontem, então agora vale sugerir as cinzas de invocação e zoar de leve as 40 mortes.'
const REPLY = 'Quarenta mortes? Chama uma cinza de invocação e para de sofrer sozinho!'
const QUESTION = 'mika, como eu passo da Malenia?'

async function ask(page: Page, text: string, reply: string): Promise<void> {
  await clickDockButton(page, 'Chat (Ctrl+Space)')
  await page.locator('textarea[name="prompt"]').fill(text)
  await page.keyboard.press('Enter')
  await expect(page.getByText(reply).first()).toBeVisible({ timeout: 30_000 })
}

test('memória: o raciocínio de cada resposta abre em um accordion', async ({ app, llm }) => {
  test.setTimeout(180_000)
  llm.setThinking(THOUGHT)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  await expect(page.getByTestId('voice-waveform')).toBeVisible({ timeout: 20_000 })

  const settingsPromise = app.waitForEvent('window')
  await clickDockButton(page, 'Configurações')
  const settings = await settingsPromise
  await settings.waitForLoadState('domcontentloaded')
  await settings.getByLabel('Abrir paleta de comandos').click()
  await settings.getByLabel('Buscar configurações').fill('Memória')
  await settings.keyboard.press('Enter')

  const list = settings.getByTestId('memory-thoughts')
  const refresh = settings.getByRole('button', { name: 'Atualizar', exact: true })
  await expect(list.getByText(/Nenhum pensamento por enquanto/)).toBeVisible({ timeout: 15_000 })

  // Switch off (default): the model is told not to think, so nothing is listed.
  llm.setReply('Tudo em cima!')
  await ask(page, 'oi mika, tudo certo?', 'Tudo em cima!')
  await refresh.click()
  await expect(list.getByText(/Nenhum pensamento por enquanto/)).toBeVisible()
  await list.scrollIntoViewIfNeeded()
  await settings.screenshot({ path: artifactPath('memory-thoughts-empty.png') })

  await settings.getByRole('switch', { name: 'Raciocínio Estendido' }).click()
  await expect(settings.getByRole('switch', { name: 'Raciocínio Estendido' })).toBeChecked()
  llm.setReply(REPLY)
  await ask(page, QUESTION, 'Quarenta mortes?')

  // The bubble shows while the reply still streams; the thought is kept when the turn ends.
  const rows = settings.getByTestId('memory-thought')
  await expect(async () => {
    await refresh.click()
    await expect(rows).toHaveCount(1, { timeout: 1_000 })
  }).toPass({ timeout: 20_000 })
  const thought = rows.getByText(/cinzas de invocação/)
  await expect(rows.getByText(QUESTION)).toBeVisible()
  await expect(thought, 'começa fechado').toBeHidden()
  await list.scrollIntoViewIfNeeded()
  await settings.screenshot({ path: artifactPath('memory-thoughts-closed.png') })

  // Keyboard opens it like the mouse does.
  await rows.locator('summary').focus()
  await settings.keyboard.press('Enter')
  await expect(thought).toBeVisible()
  await expect(page.getByText(/cinzas de invocação e zoar/), 'o raciocínio não vaza para a conversa').toHaveCount(0)
  await settings.screenshot({ path: artifactPath('memory-thoughts-open.png') })

  // Clearing the conversation takes the thoughts with it.
  await page.evaluate(() =>
    (window as unknown as { electronAPI: { runtime: { clearChatHistory: () => Promise<unknown> } } }).electronAPI.runtime.clearChatHistory(),
  )
  await refresh.click()
  await expect(rows).toHaveCount(0)

  writeArtifact('memory-thoughts', { hiddenWhileOff: true, listedWhenOn: 1, startsClosed: true, clearedWithConversation: true })
})
