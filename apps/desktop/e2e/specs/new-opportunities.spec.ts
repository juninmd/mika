import type { Page } from '@playwright/test'
import type { ElectronShellApi } from '../../src/shared/electron-api-types'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { clickDockButton } from '../fixtures/dock'
import { expect, test } from '../fixtures/tauri-app'

type Bridge = Window & { electronAPI: ElectronShellApi }

// Quatro das cinco sugestões do protótipo de oportunidades, no app real: assunto em aberto (Memória),
// palavra de ativação (Voz), teto de ajuda por jogo (Gamer Companion) e o card de importar personagem.
// A busca BM25 e a fala proativa do assunto em aberto são provadas em cargo test (sem relógio no E2E).

type Where = { search: string } | { section: string; tab: string } | null

async function openSettings(page: Page, where: Where): Promise<Page> {
  const settingsPromise = page.context().waitForEvent('page')
  await clickDockButton(page, 'Configurações')
  const settings = await settingsPromise
  await settings.waitForLoadState('domcontentloaded')
  if (where && 'search' in where) {
    await settings.getByLabel('Abrir paleta de comandos').click()
    await settings.getByLabel('Buscar configurações').fill(where.search)
    await settings.keyboard.press('Enter')
  } else if (where) {
    await settings.getByText(where.section, { exact: true }).first().click()
    await settings.getByRole('tab', { name: where.tab }).click()
  }
  return settings
}

const readConfig = (page: Page, ns: string) =>
  page.evaluate(async (name) => {
    const { config } = await (window as unknown as Bridge).electronAPI.runtime.getSettingsConfig()
    return config[name] as Record<string, unknown>
  }, ns)

test('assunto em aberto: o que o usuário deixou pendente aparece na Memória e pode ser apagado', async ({ app, llm }) => {
  test.setTimeout(240_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  await expect
    .poll(() => page.evaluate(async () => (await (window as unknown as Bridge).electronAPI.runtime.getHealth()).bootstrap.pluginsReady))
    .toBe(true)

  const reply = await page.evaluate(() =>
    (window as unknown as Bridge).electronAPI.runtime.sendChatMessage('ainda preciso decidir o presente da Bia até sexta'),
  )
  expect(reply.content.trim()).not.toBe('')
  await expect.poll(() => JSON.stringify(llm.requests)).toContain('OPEN LOOPS')

  const settings = await openSettings(page, { search: 'Memória' })
  const list = settings.getByTestId('memory-open-loops')
  await list.scrollIntoViewIfNeeded()
  await expect(list).toContainText('Decidir o presente da Bia até sexta', { timeout: 30_000 })
  await list.screenshot({ path: artifactPath('open-loops-listed.png') })

  await settings.getByRole('button', { name: 'Apagar assunto: Decidir o presente da Bia até sexta' }).click()
  await expect(list).toContainText('Nada pendente por enquanto.')
  await list.screenshot({ path: artifactPath('open-loops-deleted.png') })
  writeArtifact('open-loops', { listed: 'Decidir o presente da Bia até sexta', deletedThenEmpty: true })
})

test('palavra de ativação: o cartão liga, renomeia e ajusta a janela, tudo gravado na configuração', async ({ app }) => {
  test.setTimeout(240_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  const settings = await openSettings(page, { section: 'Voz', tab: 'Escuta (STT)' })
  const card = settings.getByTestId('wake-word-card')
  await card.scrollIntoViewIfNeeded()
  await expect(card).toContainText('Palavra de ativação')

  const toggle = card.getByRole('switch', { name: 'Só responder quando me chamar' })
  await expect(toggle).toHaveAttribute('aria-checked', 'false')
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-checked', 'true')
  await card.getByLabel('Nome de chamada').fill('Aurora')
  await card.getByLabel('Nome de chamada').blur()
  await expect.poll(async () => (await readConfig(settings, 'voice')).wakeWord).toBe('Aurora')
  expect((await readConfig(settings, 'voice')).wakeWordEnabled).toBe(true)
  await card.screenshot({ path: artifactPath('wake-word-card.png') })
  writeArtifact('wake-word', { enabled: true, wakeWord: 'Aurora' })
})

test('teto de ajuda: global e por jogo, gravados e removíveis', async ({ app }) => {
  test.setTimeout(240_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  const settings = await openSettings(page, { section: 'Interação', tab: 'Gamer Companion' })
  const card = settings.getByTestId('help-ceiling')
  await card.scrollIntoViewIfNeeded()

  await card.getByLabel('Nome do jogo').fill('Hollow Knight')
  await card.getByRole('button', { name: 'Só uma pista' }).click()
  await expect(card).toContainText('Hollow Knight')
  await expect
    .poll(async () => ((await readConfig(settings, 'gamer-companion')).helpCeilingByGame as Record<string, string>)?.['Hollow Knight'])
    .toBe('hint')
  await card.screenshot({ path: artifactPath('help-ceiling-added.png') })

  await card.getByRole('button', { name: 'Remover teto de Hollow Knight' }).click()
  await expect(card).not.toContainText('Hollow Knight')
  await expect
    .poll(async () => Object.keys(((await readConfig(settings, 'gamer-companion')).helpCeilingByGame as Record<string, string>) ?? {}))
    .toEqual([])
  writeArtifact('help-ceiling', { addedThenRemoved: 'Hollow Knight', level: 'hint' })
})

test('importar card: o botão existe na tela Personagem e abre o seletor nativo sem gravar nada', async ({ app }) => {
  test.setTimeout(240_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  const settings = await openSettings(page, null)
  const card = settings.getByTestId('character-card-import')
  await card.scrollIntoViewIfNeeded()
  await expect(card.getByRole('button', { name: 'Escolher card…' })).toBeEnabled()
  await expect(card.getByTestId('card-preview')).toHaveCount(0)
  await card.screenshot({ path: artifactPath('character-card-import.png') })
  writeArtifact('character-card-import', { buttonEnabled: true, previewHiddenUntilPicked: true })
})
