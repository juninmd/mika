import type { Locator, Page } from '@playwright/test'
import type { ElectronShellApi } from '../../src/shared/electron-api-types'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { clickDockButton } from '../fixtures/dock'
import { expect, test } from '../fixtures/tauri-app'

type Bridge = Window & { electronAPI: ElectronShellApi }
type ToolResult = { success: boolean; data?: unknown }

// Mapa mental da memória (Configurações > Memória): lê o que a Mika guardou de verdade (grafo social
// e memória episódica, pelo `memory_console` real) e o redesenha a cada fato novo, editado ou apagado.
// Nada aqui é dado de tela: tudo entra pelas ferramentas de produção e pelo turno de chat.

const tool = (page: Page, name: string, args: Record<string, unknown>) =>
  page.evaluate(([n, a]) => (window as unknown as Bridge).electronAPI.runtime.executeTool(n as string, a as Record<string, unknown>), [name, args] as const) as Promise<ToolResult>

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

const view = async (canvas: Locator) => {
  const [x, y, k] = ((await canvas.getAttribute('data-view')) ?? '0,0,1').split(',').map(Number)
  return { x, y, k }
}
const node = (map: Locator, name: string | RegExp) => map.getByRole('button', { name })

test('mapa mental: vazio, depois alimentado pelo armazenamento real, com ramos, zoom, arrastar, detalhe e apagar', async ({ app, llm }) => {
  test.setTimeout(300_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  await expect
    .poll(() => page.evaluate(async () => (await (window as unknown as Bridge).electronAPI.runtime.getHealth()).bootstrap.pluginsReady))
    .toBe(true)

  // Estado vazio: sem memória nenhuma, o card diz isso em vez de desenhar uma árvore falsa.
  let settings = await openMemory(page)
  const map = settings.getByTestId('memory-map')
  await map.scrollIntoViewIfNeeded()
  await expect(map).toContainText('Nada para mapear ainda')
  await expect(map.getByTestId('memory-map-canvas')).toHaveCount(0)
  await map.screenshot({ path: artifactPath('memory-map-empty.png') })
  await settings.close()

  // Memória real: fatos do usuário, uma pessoa com relação, fatos dela e um momento (turno de chat).
  for (const fact of ['gosta de café expresso', 'joga Hades no fim de semana', 'trabalha com Rust']) {
    expect(await tool(page, 'memory_console', { action: 'add_fact', fact })).toMatchObject({ success: true })
  }
  expect(await tool(page, 'person_catalog', { action: 'upsert', name: 'Pedro', type: 'real_person' })).toMatchObject({ success: true })
  expect(await tool(page, 'person_catalog', { action: 'add_relationship', name: 'Pedro', label: 'irmão' })).toMatchObject({ success: true })
  for (const fact of ['mora em Curitiba', 'torce pelo Coritiba']) {
    expect(await tool(page, 'person_catalog', { action: 'add_fact', subject: 'Pedro', fact })).toMatchObject({ success: true })
  }
  expect(await tool(page, 'person_catalog', { action: 'add_fact', subject: 'Marina', fact: 'toca violão' })).toMatchObject({ success: true })
  const reply = await page.evaluate(() => (window as unknown as Bridge).electronAPI.runtime.sendChatMessage('hoje terminei a fase final do Hades'))
  expect(reply.content.trim()).not.toBe('')
  expect(llm.requests.length).toBeGreaterThan(0)

  settings = await openMemory(page)
  const filled = settings.getByTestId('memory-map')
  await filled.scrollIntoViewIfNeeded()
  const canvas = filled.getByTestId('memory-map-canvas')
  await expect(canvas).toBeVisible({ timeout: 15_000 })

  // Raiz e três ramos; as folhas vêm do armazenamento, com os fatos do Pedro só aparecendo ao abrir a pessoa.
  for (const branch of ['Memória', 'Sobre você', 'Pessoas', 'Momentos']) await expect(node(filled, branch)).toBeVisible()
  await expect(node(filled, 'gosta de café expresso')).toBeVisible()
  await expect(node(filled, 'Pedro')).toBeVisible()
  await expect(node(filled, 'Marina')).toBeVisible()
  await expect(node(filled, /hoje terminei a fase/)).toBeVisible()
  await expect(node(filled, 'mora em Curitiba')).toHaveCount(0)
  await expect(canvas).toContainText('irmão')
  await filled.screenshot({ path: artifactPath('memory-map-initial.png') })

  // Abrir a pessoa mostra os fatos dela; o detalhe do fato traz a confiança.
  await node(filled, 'Pedro').click()
  await expect(node(filled, 'mora em Curitiba')).toBeVisible()
  await expect(node(filled, 'torce pelo Coritiba')).toBeVisible()
  await expect(settings.getByTestId('memory-map-detail')).toContainText('Fatos: 2')
  await node(filled, 'mora em Curitiba').click()
  await expect(settings.getByTestId('memory-map-detail')).toContainText('Confiança')
  await filled.screenshot({ path: artifactPath('memory-map-person-open.png') })

  // Fechar o ramo "Sobre você" esconde as folhas dele; abrir de novo traz de volta.
  await node(filled, 'Sobre você').click()
  await expect(node(filled, 'gosta de café expresso')).toHaveCount(0)
  await node(filled, 'Sobre você').click()
  await expect(node(filled, 'gosta de café expresso')).toBeVisible()

  // Zoom pelos botões e pela roda, arrastar e centralizar.
  const fit = await view(canvas)
  await settings.getByRole('button', { name: 'Aproximar' }).click()
  expect((await view(canvas)).k).toBeGreaterThan(fit.k)
  await settings.getByRole('button', { name: 'Afastar' }).click()
  await settings.getByRole('button', { name: 'Afastar' }).click()
  expect((await view(canvas)).k).toBeLessThan(fit.k)
  const box = (await canvas.boundingBox())!
  await settings.mouse.move(box.x + box.width / 2, box.y + 40)
  await settings.mouse.wheel(0, -300)
  await expect.poll(async () => (await view(canvas)).k).toBeGreaterThan(fit.k * 0.8)
  const before = await view(canvas)
  await settings.mouse.move(box.x + 30, box.y + box.height - 30)
  await settings.mouse.down()
  await settings.mouse.move(box.x + 130, box.y + box.height - 80, { steps: 6 })
  await settings.mouse.up()
  const dragged = await view(canvas)
  expect(dragged.x).not.toBe(before.x)
  expect(dragged.y).not.toBe(before.y)
  await settings.getByRole('button', { name: 'Centralizar mapa' }).click()
  expect(await view(canvas)).toEqual(fit)

  // Editar e apagar na lista abaixo refletem no mapa; o fato apagado também some do armazenamento.
  await settings.getByRole('button', { name: 'Editar fato: gosta de café expresso' }).first().click()
  await settings.getByLabel('Editar fato', { exact: true }).fill('gosta de café coado')
  await settings.getByRole('button', { name: 'Salvar fato' }).click()
  await expect(node(filled, 'gosta de café coado')).toBeVisible()
  await expect(node(filled, 'gosta de café expresso')).toHaveCount(0)
  await settings.getByRole('button', { name: 'Apagar fato: trabalha com Rust', exact: true }).first().click()
  await settings.getByRole('button', { name: 'Apagar', exact: true }).click()
  await expect(node(filled, 'trabalha com Rust')).toHaveCount(0)
  await filled.screenshot({ path: artifactPath('memory-map-after-edit.png') })

  writeArtifact('memory-map', {
    branches: ['Sobre você', 'Pessoas', 'Momentos'],
    personFactsUnderPedro: 2,
    editedFactShown: 'gosta de café coado',
    deletedFactGone: 'trabalha com Rust',
    zoomAndDragAndCenterChecked: true,
  })
})

test('mapa mental com muitas memórias: mostra no máximo 24 por ramo e diz quantas ficaram de fora', async ({ app }) => {
  test.setTimeout(300_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  await expect
    .poll(() => page.evaluate(async () => (await (window as unknown as Bridge).electronAPI.runtime.getHealth()).bootstrap.pluginsReady))
    .toBe(true)
  // Frases bem diferentes entre si: o grafo social funde fatos quase iguais, e aqui o total tem de ser exato.
  const topics = ['café', 'jazz', 'xadrez', 'Rust', 'Hades', 'trilha', 'pintura', 'astronomia', 'ramen', 'bicicleta', 'poesia', 'surf', 'origami', 'cinema', 'tênis', 'física', 'vinil', 'crochê', 'sudoku', 'jardim', 'ukulele', 'maratona', 'fotografia', 'cerâmica', 'xícara', 'mergulho', 'tricô', 'dominó', 'saxofone', 'escalada']
  for (const topic of topics) {
    expect(await tool(page, 'memory_console', { action: 'add_fact', fact: `adora ${topic} desde criança` })).toMatchObject({ success: true })
  }
  for (let i = 1; i <= 26; i++) {
    expect(await tool(page, 'person_catalog', { action: 'add_relationship', name: `Pessoa ${i}`, label: 'amigo' })).toMatchObject({ success: true })
  }

  const settings = await openMemory(page)
  const map = settings.getByTestId('memory-map')
  await map.scrollIntoViewIfNeeded()
  await expect(map.getByTestId('memory-map-canvas')).toBeVisible({ timeout: 15_000 })
  const detail = settings.getByTestId('memory-map-detail')
  await map.getByRole('button', { name: 'Sobre você' }).click({ force: true })
  await expect(detail).toContainText('Mostrando 24 de 30')
  await map.getByRole('button', { name: 'Pessoas' }).click({ force: true })
  await expect(detail).toContainText('Mostrando 24 de 26')
  await map.getByRole('button', { name: 'Pessoas' }).click({ force: true })
  await expect(map.getByRole('button', { name: /^Pessoa \d+$/ })).toHaveCount(24)
  await map.screenshot({ path: artifactPath('memory-map-many.png') })
  writeArtifact('memory-map-many', { factsTotal: 30, factsShown: 24, peopleTotal: 26, peopleShown: 24 })
})
