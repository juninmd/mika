import type { Page } from '@playwright/test'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { clickDockButton } from '../fixtures/dock'
import { expect, test } from '../fixtures/tauri-app'

// The memory tidy: what repeats another fact, or has already passed, leaves the list; the Memória screen shows
// what left and why, and brings it back. A second run asks the model nothing it has already decided.
type Fact = { fact: string; active?: boolean; tidied?: { why: string }; kept?: boolean }
type Answer = { success: boolean; error?: string; data?: { left?: number; graph?: { facts?: Fact[] } } }
type Runtime = { executeTool(name: string, args: Record<string, unknown>): Promise<Answer> }

const CAT = 'tem um gato'
const EXAM = 'faz a prova de cálculo na sexta'
const OTHERS = ['mora em Recife com o gato Pixel', 'gosta de café sem açúcar', 'programa em Rust', 'joga xadrez à noite', 'estuda física quântica', 'torce para o Sport', 'odeia coentro']

async function openMemory(page: Page): Promise<Page> {
  const opened = page.context().waitForEvent('page')
  await clickDockButton(page, 'Configurações')
  const settings = await opened
  await settings.waitForLoadState('domcontentloaded')
  await settings.getByLabel('Abrir paleta de comandos').click()
  await settings.getByLabel('Buscar configurações').fill('Memória')
  await settings.keyboard.press('Enter')
  return settings
}

test('the tidy takes repeated and past facts off the list, and the screen brings one back', async ({ app }) => {
  test.setTimeout(240_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  const memory = (args: Record<string, unknown>) =>
    page.evaluate((a) => (window as unknown as { electronAPI: { runtime: Runtime } }).electronAPI.runtime.executeTool('memory_console', a), args)
  expect(await memory({ action: 'tidy_now' })).toMatchObject({ success: true, data: { left: 0, tooFew: true } })
  for (const fact of [CAT, EXAM, ...OTHERS]) expect((await memory({ action: 'add_fact', fact })).success).toBe(true)
  const inUse = async () => ((await memory({ action: 'snapshot' })).data?.graph?.facts ?? []).filter((fact) => fact.active !== false).map((fact) => fact.fact)

  const settings = await openMemory(page)
  await settings.setViewportSize({ width: 1280, height: 1000 })
  await settings.getByRole('button', { name: 'Arrumar agora' }).click()
  const gone = settings.getByTestId('memory-tidied')
  await expect(gone.getByRole('listitem')).toHaveCount(2, { timeout: 60_000 })
  await expect(gone.getByRole('listitem').filter({ hasText: CAT })).toContainText('Repetia outro fato')
  await expect(gone.getByRole('listitem').filter({ hasText: EXAM })).toContainText('Já passou')
  expect((await inUse()).sort()).toEqual([...OTHERS].sort())
  await expect(settings.getByText('Fatos que saíram: 2')).toBeVisible()
  await expect(settings.getByText(/^Última: /)).toBeVisible()
  await gone.scrollIntoViewIfNeeded()
  await settings.screenshot({ path: artifactPath('memory-tidy.png') })

  await gone.getByRole('button', { name: `Trazer de volta: ${EXAM}` }).click()
  await expect(gone.getByRole('listitem')).toHaveCount(1)
  expect(await inUse()).toContain(EXAM)

  // The user said that it stays, so the same answer of the model does not take it again.
  expect(await memory({ action: 'tidy_now' })).toMatchObject({ success: true, data: { left: 0 } })
  expect(await inUse()).toContain(EXAM)
  await settings.screenshot({ path: artifactPath('memory-tidy-restored.png') })
  writeArtifact('memory-tidy', { left: [CAT, EXAM], restored: EXAM, inUse: (await inUse()).length })
})
