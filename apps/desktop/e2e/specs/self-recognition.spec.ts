import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import type { ElectronShellApi } from '../../src/shared/electron-api-types'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { outgoingSystem } from '../fixtures/outgoing-prompt'
import { callE2eHook, expect, test as base } from '../fixtures/tauri-app'

type Bridge = Window & { electronAPI: ElectronShellApi }

// Mika is on the desktop she watches. The profile starts as the vision used to leave it: a card about
// her, seen 24 times. She has to know that avatar is her, whatever the skin.

const sighting = (id: string, name: string) => ({
  id,
  primaryName: name,
  type: 'fictional_character',
  mentions: [{ id: `${id}-m`, source: 'vision', text: 'On the screen.', timestamp: 1 }],
  mentionCount: 24,
  createdAt: 1,
  updatedAt: 1,
})

const test = base.extend({
  profile: async ({ profile }, use) => {
    const dir = join(profile.userDataDir, 'plugins', 'mika.person-catalog')
    mkdirSync(dir, { recursive: true })
    const persons = [sighting('pc_00000001', 'Mika'), sighting('pc_00000002', 'Capitã Aurora')]
    writeFileSync(join(dir, 'catalog.json'), JSON.stringify({ version: 1, persons, aliasMap: {} }))
    await use(profile)
  },
})

async function catalogNames(page: Page): Promise<string[]> {
  const result = await page.evaluate(() =>
    (window as unknown as Bridge).electronAPI.runtime.executeTool('person_catalog', { action: 'list' }),
  )
  expect(result.success).toBe(true)
  return (result.data as { primaryName: string }[]).map((person) => person.primaryName).sort()
}

async function systemWearing(page: Page, llm: Parameters<typeof outgoingSystem>[0], modelPath: string, question: string) {
  await page.evaluate((path) => (window as unknown as Bridge).electronAPI.runtime.saveSetting('character.modelPath', path), modelPath)
  await page.evaluate((text) => (window as unknown as Bridge).electronAPI.runtime.sendChatMessage(text), question)
  return outgoingSystem(llm, question)
}

test('a Mika se reconhece: sem ficha de si mesma no catálogo e sabendo a skin que veste', async ({ app, llm }) => {
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  await expect
    .poll(() => page.evaluate(async () => (await (window as unknown as Bridge).electronAPI.runtime.getHealth()).bootstrap.pluginsReady))
    .toBe(true)
  expect(await catalogNames(page), 'the card the old sightings left is gone').toEqual(['Capitã Aurora'])

  const seen = ['Mika', 'Suave Haikara', 'Solid Snake'].map((name) => ({ name, type: 'fictional_character', confidence: 'high' }))
  const observed = await callE2eHook<{ people: { name: string }[] }>(page, 'vision-ingest', {
    raw: `Um jogo aberto.\nGAME_SIGNAL: ${JSON.stringify({ isLikelyGame: true, game: 'MGS', people: seen })}`,
  })
  expect(observed.people.map((person) => person.name)).toEqual(['Solid Snake'])
  const names = await catalogNames(page)
  expect(names, 'a new sighting of herself makes no card').toEqual(['Capitã Aurora', 'Solid Snake'])

  const haikara = await systemWearing(page, llm, 'vrm/mika/mika-suave.vrm#look=haikara', 'que roupa é essa?')
  expect(haikara).toContain('Skin your avatar wears right now:** "Suave Haikara"')
  const mel = await systemWearing(page, llm, 'vrm/mika/mika-mel.vrm', 'e agora?')
  expect(mel).toContain('Skin your avatar wears right now:** "Mika Mel"')

  const opened = app.waitForEvent('window')
  await page.evaluate(() => (window as unknown as Bridge).electronAPI.shell.openSettings())
  const settings = await opened
  await settings.waitForLoadState('domcontentloaded')
  await settings.getByLabel('Abrir paleta de comandos').click()
  await settings.getByLabel('Buscar configurações').fill('person-catalog')
  await settings.keyboard.press('Enter')
  const card = settings.getByText('Solid Snake', { exact: true }).first()
  await expect(card).toBeVisible({ timeout: 15_000 })
  await card.scrollIntoViewIfNeeded()
  await settings.screenshot({ path: artifactPath('self-recognition-catalog.png') })
  writeArtifact('self-recognition', { catalog: names, observed: observed.people, skins: ['Suave Haikara', 'Mika Mel'] })
})
