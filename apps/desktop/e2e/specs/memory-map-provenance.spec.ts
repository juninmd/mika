import type { Page } from '@playwright/test'
import type { ElectronShellApi } from '../../src/shared/electron-api-types'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { clickDockButton } from '../fixtures/dock'
import { expect, test } from '../fixtures/tauri-app'

type Bridge = Window & { electronAPI: ElectronShellApi }
type ToolResult = { success: boolean; data?: unknown }
type SnapshotFact = {
  id: string
  fact: string
  active?: boolean
  supersededBy?: string
  createdAt?: number
  updatedAt?: number
  confidence: number
  sourceTurnId?: string
}
type Snapshot = {
  episodic?: Array<{ id: string; content: string; metadata?: string }>
  graph?: { facts?: SnapshotFact[] }
}

// Mapa mental da memória com proveniência (Configurações > Memória): origem de cada nó, busca sem
// acento em texto e metadados, filtro por origem, cadeia de substituição e esquecimento confirmado.
// Tudo entra pelas ferramentas de produção e por um turno de chat real; nada é mock de tela.

const tool = (page: Page, name: string, args: Record<string, unknown>) =>
  page.evaluate(
    ([n, a]) =>
      (window as unknown as Bridge).electronAPI.runtime.executeTool(n as string, a as Record<string, unknown>),
    [name, args] as const,
  ) as Promise<ToolResult>

const snapshot = async (page: Page): Promise<Snapshot> => {
  const result = await tool(page, 'memory_console', { action: 'snapshot' })
  expect(result.success).toBe(true)
  return (result.data ?? {}) as Snapshot
}

async function openMemory(page: Page): Promise<Page> {
  const settingsPromise = page.context().waitForEvent('page')
  await clickDockButton(page, 'Configurações')
  const settings = await settingsPromise
  await settings.waitForLoadState('domcontentloaded')
  await settings.getByLabel('Abrir paleta de comandos').click()
  await settings.getByLabel('Buscar configurações').fill('Memória')
  await settings.keyboard.press('Enter')
  return settings
}

test('mapa mental com proveniência: origem, busca sem acento, cadeia de substituição e apagar confirmado', async ({ app }) => {
  test.setTimeout(300_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  await expect
    .poll(() =>
      page.evaluate(async () => (await (window as unknown as Bridge).electronAPI.runtime.getHealth()).bootstrap.pluginsReady),
    )
    .toBe(true)

  for (const fact of ['gosta de café expresso', 'joga Hades no fim de semana', 'trabalha com Rust']) {
    expect(await tool(page, 'memory_console', { action: 'add_fact', fact })).toMatchObject({ success: true })
  }
  const oldFact = await tool(page, 'memory_console', { action: 'add_fact', fact: 'fuma cigarro' })
  expect(oldFact).toMatchObject({ success: true })
  const oldId = (oldFact.data as { id: string }).id
  expect(await tool(page, 'memory_console', { action: 'add_fact', fact: 'parou de fumar cigarro' })).toMatchObject({
    success: true,
  })
  expect(await tool(page, 'person_catalog', { action: 'upsert', name: 'Pedro', type: 'real_person' })).toMatchObject({
    success: true,
  })
  expect(await tool(page, 'person_catalog', { action: 'add_relationship', name: 'Pedro', label: 'irmão' })).toMatchObject({
    success: true,
  })
  for (const fact of ['mora em Curitiba', 'torce pelo Coritiba']) {
    expect(await tool(page, 'person_catalog', { action: 'add_fact', subject: 'Pedro', fact })).toMatchObject({
      success: true,
    })
  }
  expect(await tool(page, 'person_catalog', { action: 'add_fact', subject: 'Marina', fact: 'toca violão' })).toMatchObject({
    success: true,
  })
  const reply = await page.evaluate(() =>
    (window as unknown as Bridge).electronAPI.runtime.sendChatMessage('hoje terminei a fase final do Hades'),
  )
  expect(reply.content.trim()).not.toBe('')
  const seed = await snapshot(page)
  const retired = seed.graph?.facts?.find((fact) => fact.id === oldId)
  expect(retired, 'contradição aposenta o fato antigo pelo supersededBy real').toMatchObject({ active: false })
  expect(retired?.supersededBy).toBeTruthy()
  expect(retired?.createdAt).toBeGreaterThan(0)
  expect(seed.episodic?.some((memory) => memory.metadata?.includes('"source":"chat"'))).toBe(true)

  const settings = await openMemory(page)
  const filled = settings.getByTestId('memory-map')
  await filled.scrollIntoViewIfNeeded()
  const card = filled.locator('..')
  const canvas = filled.getByTestId('memory-map-canvas')
  await expect(canvas).toBeVisible({ timeout: 15_000 })
  const provenance = filled.getByTestId('memory-map-provenance')
  await expect(provenance).toBeVisible()
  await expect(provenance.getByTestId('memory-map-provenance-legend')).toContainText('Manual')
  await expect(provenance.getByTestId('memory-map-provenance-legend')).toContainText('Conversa')

  const node = (name: string | RegExp) => filled.getByRole('button', { name })
  const detail = settings.getByTestId('memory-map-detail')

  // Origem real por nó: fato manual, episódio de conversa e pessoa social.
  const cafe = node('gosta de café expresso')
  await expect(cafe).toHaveAttribute('data-provenance-origin', 'manual')
  const chatEpisode = node(/hoje terminei a fase/)
  await expect(chatEpisode).toHaveAttribute('data-provenance-origin', 'conversation')
  await expect(node('Pedro')).toHaveAttribute('data-provenance-origin', 'social')
  await expect(node('Marina')).toHaveAttribute('data-provenance-origin', 'social')

  // Detalhe de proveniência ao clicar em um fato ativo.
  await cafe.click()
  await expect(detail).toContainText('Origem: Manual')
  await expect(detail).toContainText('Ativo')
  await expect(detail).toContainText('Confiança: 80%')
  await expect(detail).toContainText('Criado em')
  await expect(detail).toContainText('Aprendido em')
  await expect(detail.getByTestId('memory-map-provenance-turn')).toHaveCount(0)
  await expect(detail.getByRole('button', { name: /Apagar fato/ })).toBeVisible()
  await card.screenshot({ path: artifactPath('memory-map-provenance-after.png') })

  // Episódio de conversa mostra origem e permite apagar só com confirmação.
  await chatEpisode.click()
  await expect(detail).toContainText('Origem: Conversa')
  await expect(detail.getByRole('button', { name: /Apagar momento/ })).toBeVisible()
  // Pessoa social mostra origem e ação de esquecer com confirmação.
  await node('Pedro').click()
  await expect(detail).toContainText('Origem: Social')
  await expect(detail.getByRole('button', { name: /Esquecer pessoa/ })).toBeVisible()

  // Busca sem acento em texto do nó e em metadado de origem.
  const search = settings.getByLabel('Buscar no mapa')
  await search.fill('cafe')
  await expect(cafe).toHaveAttribute('data-dimmed', 'false')
  await expect(node('trabalha com Rust')).toHaveAttribute('data-dimmed', 'true')
  await expect(filled.getByTestId('memory-map-provenance-count')).toBeVisible()
  await expect(filled.getByTestId('memory-map-provenance-count')).toContainText('nós em destaque')
  await search.fill('conversa')
  await expect(chatEpisode).toHaveAttribute('data-dimmed', 'false')
  await expect(cafe).toHaveAttribute('data-dimmed', 'true')
  await search.fill('')

  // Filtro por origem + realce, e desligar o realce libera todos os nós.
  await provenance.getByRole('button', { name: /Filtrar por origem/ }).click()
  await settings.getByRole('option', { name: 'Manual' }).click()
  await expect(cafe).toHaveAttribute('data-dimmed', 'false')
  await expect(chatEpisode).toHaveAttribute('data-dimmed', 'true')
  const highlight = provenance.getByRole('switch', { name: 'Destacar origem' })
  await highlight.click()
  await expect(chatEpisode).toHaveAttribute('data-dimmed', 'false')
  await highlight.click()
  await expect(chatEpisode).toHaveAttribute('data-dimmed', 'true')
  await provenance.getByRole('button', { name: /Filtrar por origem/ }).click()
  await settings.getByRole('option', { name: 'Todas as origens' }).click()
  await expect(chatEpisode).toHaveAttribute('data-dimmed', 'false')

  // Mostrar substituídos revela o fato aposentado e a aresta de substituição real.
  const showSuperseded = provenance.getByRole('switch', { name: 'Mostrar substituídos' })
  await showSuperseded.click()
  const retiredNode = node('fuma cigarro')
  const activeNode = node('parou de fumar cigarro')
  await expect(retiredNode).toHaveAttribute('data-superseded', 'true')
  await expect(activeNode).toHaveAttribute('data-superseded', 'false')
  await expect(canvas.locator('[data-edge-kind="replacement"]')).toHaveCount(1)
  await expect(canvas).toContainText('Substituído por')
  await retiredNode.click()
  await expect(detail).toContainText('Substituído')
  await expect(detail.getByTestId('provenance-replaced-by')).toContainText('parou de fumar cigarro')
  await card.screenshot({ path: artifactPath('memory-map-provenance-detail.png') })
  await activeNode.click()
  await expect(detail.getByTestId('provenance-replaced')).toContainText('fuma cigarro')
  await expect(detail.getByTestId('memory-map-provenance-related')).toContainText('fuma cigarro')

  // Apagar fato exige clique explícito de confirmação; cancelar não apaga nada.
  const rust = node('trabalha com Rust')
  await rust.click()
  // Evidência do passo armado; rola até o botão e fotografa a janela para o ConfirmButton
  // não fechar sozinho em 4 s durante a espera de estabilidade do locator.
  const forgetRust = detail.getByRole('button', { name: /Apagar fato/ })
  await forgetRust.scrollIntoViewIfNeeded()
  await forgetRust.click()
  await expect(detail.getByRole('button', { name: 'Cancelar' })).toBeVisible()
  await expect(detail.getByRole('button', { name: 'Apagar', exact: true })).toBeVisible()
  await settings.screenshot({ path: artifactPath('memory-map-provenance-prune-confirm.png'), animations: 'disabled' })
  if (await detail.getByRole('button', { name: 'Cancelar' }).isVisible()) {
    await detail.getByRole('button', { name: 'Cancelar' }).click({ force: true })
  }
  await expect(detail.getByRole('button', { name: /Apagar fato/ })).toBeVisible()
  expect((await snapshot(page)).graph?.facts?.some((fact) => fact.fact === 'trabalha com Rust')).toBe(true)

  await detail.getByRole('button', { name: /Apagar fato/ }).click()
  await expect(detail.getByRole('button', { name: 'Cancelar' })).toBeVisible()
  await detail.getByRole('button', { name: 'Cancelar' }).click({ force: true })
  await expect(detail.getByRole('button', { name: /Apagar fato/ })).toBeVisible()
  expect((await snapshot(page)).graph?.facts?.some((fact) => fact.fact === 'trabalha com Rust')).toBe(true)

  await detail.getByRole('button', { name: /Apagar fato/ }).click()
  await detail.getByRole('button', { name: 'Apagar', exact: true }).click({ force: true })
  await expect(rust).toHaveCount(0)
  await expect
    .poll(async () => (await snapshot(page)).graph?.facts?.some((fact) => fact.fact === 'trabalha com Rust'))
    .toBe(false)

  writeArtifact('memory-map-provenance', {
    origins: { fact: 'manual', episode: 'conversation', person: 'social' },
    accentInsensitiveSearch: true,
    provenanceMetadataSearch: true,
    originFilterWithHighlight: true,
    supersededEdgeShown: true,
    resetFactId: oldId,
    deletedFactGone: 'trabalha com Rust',
    pruneConfirmationRequired: true,
  })
})
