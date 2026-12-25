import type { Page } from '@playwright/test'
import type { ElectronShellApi } from '../../src/shared/electron-api-types'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { clickDockButton } from '../fixtures/dock'
import { expect, test } from '../fixtures/tauri-app'

type Bridge = Window & { electronAPI: ElectronShellApi }
type Fact = { id: string; fact: string }

// Painel de memória (Configurações > Memória): ver, buscar, editar e apagar o que a Mika lembra, pelo
// backend real (`memory_console` sobre o grafo social). Com o modo passageiro ligado nada pode ser
// gravado nem alterado — só lido e apagado —, e o painel tem de dizer isso em vez de falhar calado.

const tool = (page: Page, args: Record<string, unknown>) =>
  page.evaluate((a) => (window as unknown as Bridge).electronAPI.runtime.executeTool('memory_console', a), args)

async function storedFacts(page: Page): Promise<string[]> {
  const result = (await tool(page, { action: 'facts', limit: 50 })) as { data?: { facts?: Fact[] } | Fact[] }
  const data = result.data
  const facts = Array.isArray(data) ? data : (data?.facts ?? [])
  return facts.map((f) => f.fact)
}

const setPassenger = (page: Page, on: boolean) =>
  page.evaluate((v) => (window as unknown as Bridge).electronAPI.runtime.saveSetting('privacy.passengerMode', v), on)

test('painel de memória: ver, buscar, editar e apagar; modo passageiro só deixa ler e apagar', async ({ app }) => {
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  await expect
    .poll(() => page.evaluate(async () => (await (window as unknown as Bridge).electronAPI.runtime.getHealth()).bootstrap.pluginsReady))
    .toBe(true)

  for (const fact of ['gosta de café expresso', 'joga Hades no fim de semana', 'trabalha com Rust']) {
    expect((await tool(page, { action: 'add_fact', fact })) as { success: boolean }).toMatchObject({ success: true })
  }

  const settingsPromise = app.waitForEvent('window')
  await clickDockButton(page, 'Configurações')
  const settings = await settingsPromise
  await settings.waitForLoadState('domcontentloaded')
  await settings.getByLabel('Abrir paleta de comandos').click()
  await settings.getByLabel('Buscar configurações').fill('Memória')
  await settings.keyboard.press('Enter')

  // The same fact also shows in the memory map and the weekly review (which has its own edit button):
  // assert on the facts card, the one holding the facts filter.
  const factsCard = settings
    .locator('div.bg-surface-raise', { has: settings.getByLabel('Filtrar os fatos já exibidos') })
    .last()
  const factRow = (fact: string) => factsCard.getByRole('button', { name: `Editar fato: ${fact}`, exact: true })

  // Ver
  await expect(factRow('gosta de café expresso')).toBeVisible({ timeout: 15_000 })
  await expect(factRow('trabalha com Rust')).toBeVisible()

  // Buscar
  const filter = settings.getByLabel('Filtrar os fatos já exibidos')
  await filter.fill('hades')
  await expect(factRow('joga Hades no fim de semana')).toBeVisible()
  await expect(factRow('gosta de café expresso')).toHaveCount(0)
  await filter.fill('')

  // Editar
  await factRow('gosta de café expresso').click()
  const editField = settings.getByLabel('Editar fato', { exact: true })
  await editField.fill('gosta de café coado')
  await settings.getByRole('button', { name: 'Salvar fato' }).click()
  await expect(factRow('gosta de café coado')).toBeVisible()
  await expect.poll(() => storedFacts(page)).toContain('gosta de café coado')
  expect(await storedFacts(page)).not.toContain('gosta de café expresso')
  await settings.screenshot({ path: artifactPath('memory-panel-edited.png') })

  // Apagar (the armed step is a plain "Apagar" button next to "Cancelar")
  await factsCard.getByRole('button', { name: 'Apagar fato: trabalha com Rust', exact: true }).click()
  await factsCard.getByRole('button', { name: 'Apagar', exact: true }).click()
  await expect(factRow('trabalha com Rust')).toHaveCount(0)
  await expect.poll(() => storedFacts(page)).not.toContain('trabalha com Rust')

  // Modo passageiro: aviso visível, gravar/editar travados na UI e no backend, apagar segue liberado.
  await setPassenger(page, true)
  const notice = settings.getByText(/Modo passageiro ligado/)
  await expect(notice).toBeVisible()
  await expect(settings.getByRole('button', { name: 'Adicionar', exact: true })).toBeDisabled()
  await expect(factRow('gosta de café coado')).toBeDisabled()
  // Blocked is not busy: the name's Save button used to show an endless spinner here.
  await expect(settings.getByRole('button', { name: 'Salvar', exact: true })).toBeDisabled()
  const blocked = (await tool(page, { action: 'add_fact', fact: 'não pode gravar' })) as { success: boolean }
  expect(blocked.success).toBe(false)
  await settings.screenshot({ path: artifactPath('memory-panel-passenger.png') })

  await factsCard.getByRole('button', { name: 'Apagar fato: joga Hades no fim de semana', exact: true }).click()
  await factsCard.getByRole('button', { name: 'Apagar', exact: true }).click()
  await expect.poll(() => storedFacts(page)).not.toContain('joga Hades no fim de semana')

  await setPassenger(page, false)
  await expect(notice).toHaveCount(0)
  await expect(factRow('gosta de café coado')).toBeEnabled()

  const finalFacts = await storedFacts(page)
  expect(finalFacts).toEqual(['gosta de café coado'])
  writeArtifact('memory-panel', { finalFacts, passengerAddBlocked: !blocked.success })
})
