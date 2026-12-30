import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import type { ElectronShellApi } from '../../src/shared/electron-api-types'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { callE2eHook, expect, test } from '../fixtures/tauri-app'

type Bridge = Window & { electronAPI: ElectronShellApi }

// "Pessoas: Off" / "Memória: Off" is supposed to stop Mika from storing people she sees on screen.
// The real watcher pipeline (`vision-ingest`) feeds a caption containing an e-mail; catalog.json is
// the real file on the profile. Before the fix both master toggles are bypassed and the raw e-mail
// is persisted; after the fix the toggles block every write and an enabled capture is redacted.

const PHASE: 'before' | 'after' = process.env.EVIDENCE_PHASE === 'before' ? 'before' : 'after'
const NAME_A = 'Ada'
const NAME_B = 'Bia'
const EMAIL_A = 'ana@empresa.com'
const EMAIL_B = 'bia@empresa.com'

const save = (page: Page, path: string, value: unknown) =>
  page.evaluate(
    ([p, v]) => (window as unknown as Bridge).electronAPI.runtime.saveSetting(p as string, v),
    [path, value] as const,
  )

function rawObservation(name: string, email: string): string {
  const signal = {
    isLikelyGame: false,
    game: '',
    gameMoment: null,
    tense: false,
    isFunny: false,
    people: [{ name, type: 'influencer', confidence: 'high' }],
    platformContext: '',
    memeContext: '',
    newFacts: [],
  }
  return `${name} comentou: ${email}\nGAME_SIGNAL: ${JSON.stringify(signal)}`
}

async function boot(page: Page) {
  await page.waitForLoadState('domcontentloaded')
  await expect
    .poll(async () => {
      try {
        return await page.evaluate(async () => (await (window as unknown as Bridge).electronAPI.runtime.getHealth()).bootstrap.pluginsReady)
      } catch {
        return false
      }
    })
    .toBe(true)
}

type CatalogPerson = { primaryName: string; mentions?: Array<{ text?: string }> }

async function catalogList(page: Page): Promise<CatalogPerson[]> {
  return page.evaluate(async () => {
    const eAPI = (window as unknown as Bridge).electronAPI
    const envelope = (await eAPI.shell.pluginRpc({ pluginId: 'mika.person-catalog', method: 'person_catalog_list', args: { limit: 500 } })) as {
      success: boolean
      data?: { success: boolean; data?: CatalogPerson[] }
      error?: string
    }
    if (!envelope.success) throw new Error(`plugin RPC transport failed: ${envelope.error}`)
    return envelope.data?.data ?? []
  })
}

async function catalogNames(page: Page): Promise<string[]> {
  return (await catalogList(page)).map((person) => person.primaryName).sort()
}

function catalogPath(userDataDir: string): string {
  return join(userDataDir, 'plugins', 'mika.person-catalog', 'catalog.json')
}

function readCatalogFile(userDataDir: string): { persons?: Array<{ primaryName: string; mentions?: Array<{ text?: string }> }> } | null {
  const path = catalogPath(userDataDir)
  if (!existsSync(path)) return null
  return JSON.parse(readFileSync(path, 'utf8')) as { persons?: Array<{ primaryName: string; mentions?: Array<{ text?: string }> }> }
}

async function openPessoasTab(settings: Page) {
  await settings.getByLabel('Abrir paleta de comandos').click()
  await settings.getByLabel('Buscar configurações').fill('person-catalog')
  await settings.getByRole('option', { name: /^Catálogo de Pessoas/ }).click()
  await expect(settings.locator('#tab-hero-heading')).toHaveText('Catálogo de Pessoas', { timeout: 15_000 })
}

test('toggles desligados bloqueiam a visão e o catálogo nunca grava PII crua', async ({ app, profile }) => {
  test.setTimeout(240_000)
  const page = await app.firstWindow()
  await boot(page)

  // 1. "Pessoas: Off" — vision still catalogued Ada with the raw e-mail before the fix.
  await save(page, 'memory.enabled', true)
  await save(page, 'person-catalog.enabled', false)
  await callE2eHook(page, 'vision-ingest', { raw: rawObservation(NAME_A, EMAIL_A) })
  const afterCatalogOff = await catalogNames(page)

  // 2. "Memória: Off" — the other master toggle has to stop the vision write too.
  await save(page, 'person-catalog.enabled', true)
  await save(page, 'memory.enabled', false)
  await callE2eHook(page, 'vision-ingest', { raw: rawObservation(NAME_B, EMAIL_B) })
  const afterMemoryOff = await catalogNames(page)

  if (PHASE === 'before') {
    expect(afterCatalogOff, 'Pessoas: Off deveria ter barrado o auto-upsert da visão').toContain(NAME_A)
    expect(afterMemoryOff, 'Memória: Off deveria ter barrado o auto-upsert da visão').toContain(NAME_B)
    const file = readCatalogFile(profile.userDataDir)
    const rawOnDisk = JSON.stringify(file ?? {})
    expect(rawOnDisk).toContain(EMAIL_A)
    expect(rawOnDisk).toContain(EMAIL_B)

    await save(page, 'person-catalog.enabled', false)
    await save(page, 'memory.enabled', false)
    const opened = app.waitForEvent('window')
    await page.evaluate(() => (window as unknown as Bridge).electronAPI.shell.openSettings())
    const settings = await opened
    await settings.waitForLoadState('domcontentloaded')
    await openPessoasTab(settings)
    const adaCard = settings.getByText(NAME_A, { exact: true }).first()
    await expect(adaCard).toBeVisible({ timeout: 15_000 })
    await expect(settings.getByText(NAME_B, { exact: true }).first()).toBeVisible({ timeout: 15_000 })
    await adaCard.scrollIntoViewIfNeeded()
    await settings.screenshot({ path: artifactPath('before-vision-privacy-gate.png'), fullPage: true })
    writeArtifact('before-vision-privacy-gate-state', {
      phase: PHASE,
      personCatalogEnabled: false,
      memoryEnabled: false,
      catalogWithPersonCatalogOff: afterCatalogOff,
      catalogWithMemoryOff: afterMemoryOff,
      rawEmailsOnDisk: [EMAIL_A, EMAIL_B],
      catalogFile: catalogPath(profile.userDataDir),
    })
    return
  }

  expect(afterCatalogOff, 'Pessoas: Off não pode catalogar ninguém visto na tela').toEqual([])
  expect(afterMemoryOff, 'Memória: Off não pode catalogar ninguém visto na tela').toEqual([])
  expect(existsSync(catalogPath(profile.userDataDir)), 'nenhuma escrita em disco com os toggles desligados').toBe(false)

  await save(page, 'person-catalog.enabled', false)
  await save(page, 'memory.enabled', false)
  const opened = app.waitForEvent('window')
  await page.evaluate(() => (window as unknown as Bridge).electronAPI.shell.openSettings())
  const settings = await opened
  await settings.waitForLoadState('domcontentloaded')
  await openPessoasTab(settings)
  await expect(settings.getByText(NAME_A, { exact: true })).toHaveCount(0)
  await expect(settings.getByText(NAME_B, { exact: true })).toHaveCount(0)
  const emptyState = settings.getByText('Nenhuma pessoa catalogada ainda')
  await expect(emptyState).toBeVisible({ timeout: 15_000 })
  await emptyState.scrollIntoViewIfNeeded()
  await settings.screenshot({ path: artifactPath('after-vision-privacy-gate.png'), fullPage: true })

  // 3. Both toggles on: the card appears, and the caption is redacted before touching disk.
  await save(page, 'person-catalog.enabled', true)
  await save(page, 'memory.enabled', true)
  await callE2eHook(page, 'vision-ingest', { raw: rawObservation(NAME_A, EMAIL_A) })
  expect(await catalogNames(page)).toEqual([NAME_A])
  const file = readCatalogFile(profile.userDataDir)
  const saved = file?.persons?.find((person) => person.primaryName === NAME_A)
  const mentionText = saved?.mentions?.map((mention) => mention.text ?? '').join('\n') ?? ''
  expect(mentionText).toContain('[EMAIL]')
  expect(mentionText).not.toContain(EMAIL_A)
  expect(JSON.stringify(file ?? {})).not.toContain(EMAIL_A)

  const listingPromise = app.waitForEvent('window')
  await settings.evaluate(() => {
    const views = (window as unknown as Bridge).electronAPI.shell.pluginViews
    if (!views) throw new Error('pluginViews indisponível')
    return views.open({ pluginId: 'mika.person-catalog', viewId: 'person-catalog.listing' })
  })
  const listing = await listingPromise
  await listing.waitForLoadState('domcontentloaded')
  await listing.getByText(NAME_A, { exact: true }).first().click()
  await expect(listing.getByText(/\[EMAIL\]/)).toBeVisible({ timeout: 15_000 })
  await expect(listing.getByText(EMAIL_A)).toHaveCount(0)
  await listing.screenshot({ path: artifactPath('after-vision-privacy-redacted.png'), fullPage: true })

  writeArtifact('vision-privacy-gate-state', {
    phase: PHASE,
    catalogWithPersonCatalogOff: afterCatalogOff,
    catalogWithMemoryOff: afterMemoryOff,
    enabledCatalog: await catalogNames(page),
    redactedMentionText: mentionText,
    rawEmailOnDisk: false,
    redactedShownInUi: true,
  })
})
