import type { Locator, Page } from '@playwright/test'
import type { ElectronShellApi } from '../../src/shared/electron-api-types'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { enableShellChrome } from '../fixtures/shell-chrome'
import { waitForUiIdle } from '../fixtures/settled'
import { expect, test } from '../fixtures/tauri-app'

type Bridge = Window & { electronAPI: ElectronShellApi }

const TERM = 'Elden Ring'
const PERSON = 'Bruno'
const TURN_ONE = 'Hoje joguei Elden Ring com o Bruno.'
const REPLY_ONE = 'Que bom que o Bruno jogou Elden Ring com você!'
const TURN_TWO = 'Elden Ring é meu jogo favorito.'
const NAMED_TITLE = 'Malenia'
const NAMED_TURN = 'A chefe mais difícil fica na Árvore Áurea.'
const NAMED_REPLY = 'Ela tem duas fases e ataca sem parar.'
const NAMED_QUERY = 'chefe mais difícil'

const PHASE: 'before' | 'after' = process.env.EVIDENCE_PHASE === 'before' ? 'before' : 'after'

type Seed = { mainSessionId: string; namedSessionId: string }

async function seed(page: Page, llm: { setReply: (text: string | null) => void }): Promise<Seed> {
  await page.waitForLoadState('domcontentloaded')
  await expect
    .poll(() =>
      page.evaluate(async () => (await (window as unknown as Bridge).electronAPI.runtime.getHealth()).bootstrap.pluginsReady),
    )
    .toBe(true)
  await enableShellChrome(page)
  await page.evaluate(() =>
    (window as unknown as Bridge).electronAPI.runtime.saveSetting('voice.sttEnabled', false),
  )

  const mainSessionId = await page.evaluate(
    async () => (await (window as unknown as Bridge).electronAPI.runtime.listChatSessions()).activeSessionId,
  )

  llm.setReply(REPLY_ONE)
  const firstTurn = await page.evaluate(
    (text) => (window as unknown as Bridge).electronAPI.runtime.sendChatMessage(text),
    TURN_ONE,
  )
  expect(firstTurn.content).toContain('Bruno')
  llm.setReply('Tudo certo por aqui!')
  const secondTurn = await page.evaluate(
    (text) => (window as unknown as Bridge).electronAPI.runtime.sendChatMessage(text),
    TURN_TWO,
  )
  expect(secondTurn.content.trim()).not.toBe('')

  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          const api = (window as unknown as Bridge).electronAPI.runtime
          const history = await api.getChatHistory()
          return history.messages.filter((m) => m.content.includes('Bruno')).length
        }),
      { timeout: 60_000 },
    )
    .toBeGreaterThanOrEqual(2)

  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          const result = await (window as unknown as Bridge).electronAPI.runtime.executeTool<{
            memories?: Array<{ content: string }>
          }>('list_memories', { limit: 50 }, 'background')
          return (result.data?.memories ?? []).filter((m) => m.content.includes('Elden Ring')).length
        }),
      { timeout: 60_000 },
    )
    .toBeGreaterThanOrEqual(1)

  const person = await page.evaluate(
    (name) =>
      (window as unknown as Bridge).electronAPI.runtime.executeTool(
        'person_catalog',
        {
          action: 'upsert',
          name,
          type: 'real_person',
        },
        'background',
      ),
    PERSON,
  )
  expect(person).toMatchObject({ success: true })
  await expect
    .poll(() =>
      page.evaluate(
        async (name) => {
          const response = await (window as unknown as Bridge).electronAPI.shell.pluginRpc({
            pluginId: 'mika.person-catalog',
            method: 'person_catalog_list',
            args: { limit: 200, sortBy: 'lastSeenAt' },
          })
          if (!response.success) return false
          const inner = response.data as { success?: boolean; data?: unknown } | undefined
          const list = inner && typeof inner === 'object' && inner.success === true ? inner.data : inner
          if (!Array.isArray(list)) return false
          return (list as Array<{ primaryName?: string }>).some((p) => p.primaryName === name)
        },
        PERSON,
      ),
    )
    .toBe(true)

  // Second named conversation: its title is the only place "Malenia" appears, so the palette
  // proves it labels the cross-session hit with the conversation that owns it.
  const namedSessionId = await page.evaluate(
    async (title) =>
      (await (window as unknown as Bridge).electronAPI.runtime.createChatSession(title)).session.id,
    NAMED_TITLE,
  )
  llm.setReply(NAMED_REPLY)
  const namedTurn = await page.evaluate(
    (text) => (window as unknown as Bridge).electronAPI.runtime.sendChatMessage(text),
    NAMED_TURN,
  )
  expect(namedTurn.content).toContain('duas fases')
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          const history = await (window as unknown as Bridge).electronAPI.runtime.getChatHistory()
          return history.messages.some((m) => m.content.includes('chefe mais difícil'))
        }),
      { timeout: 60_000 },
    )
    .toBe(true)
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          const result = await (window as unknown as Bridge).electronAPI.runtime.executeTool<{
            memories?: Array<{ content: string }>
          }>('list_memories', { limit: 50 }, 'background')
          return (result.data?.memories ?? []).filter((m) => m.content.includes('chefe mais difícil')).length
        }),
      { timeout: 60_000 },
    )
    .toBeGreaterThanOrEqual(1)
  await page.evaluate(
    (sessionId) => (window as unknown as Bridge).electronAPI.runtime.switchChatSession(sessionId),
    mainSessionId,
  )

  // Let the reply bubble auto-hide so the presence orb/HUD state reflects only the recall flow.
  await expect(page.getByText(NAMED_REPLY, { exact: false })).toHaveCount(0, { timeout: 30_000 })
  return { mainSessionId, namedSessionId }
}

function presenceOrb(page: Page): Locator {
  return page.locator('button[data-presence]').first()
}

async function openPalette(page: Page) {
  await page.keyboard.press('Control+k')
  const palette = page.getByRole('dialog', { name: 'Paleta de comandos' })
  await expect(palette).toBeVisible()
  return palette
}

async function searchPalette(page: Page, term: string) {
  const palette = await openPalette(page)
  await palette.getByRole('textbox').fill(term)
  return palette
}

test('Ctrl+K Recall searches conversations, memories and people, and jumps to the hit', async ({ app, llm }) => {
  test.setTimeout(300_000)
  const page = await app.firstWindow()
  const seeded = await seed(page, llm)

  if (PHASE === 'before') {
    const palette = await openPalette(page)
    await palette.getByRole('textbox').fill('')
    await waitForUiIdle(page)
    await page.screenshot({ path: artifactPath('before-recall-palette.png') })

    await palette.getByRole('textbox').fill(PERSON)
    await expect(palette.locator('[data-group]')).toHaveCount(0)
    await expect(palette.getByText('Conversas', { exact: true })).toHaveCount(0)
    await expect(palette.getByText('Memórias', { exact: true })).toHaveCount(0)
    await expect(palette.getByText('Pessoas', { exact: true })).toHaveCount(0)

    // Cross-session search: the named conversation holds the phrase, but only the active one is searched.
    await palette.getByRole('textbox').fill(NAMED_QUERY)
    await expect(presenceOrb(page)).toHaveAttribute('data-presence', 'thinking', { timeout: 15_000 })
    await expect(palette.locator('[data-group="Conversas"]')).toHaveCount(0)
    await expect(palette.getByText(NAMED_TITLE, { exact: false })).toHaveCount(0)
    await expect(palette.locator('[data-group="Memórias"]')).toContainText(NAMED_QUERY, { timeout: 15_000 })
    await waitForUiIdle(page)
    await page.screenshot({ path: artifactPath('before-cross-session-recall.png') })

    await page.keyboard.press('Escape')
    await expect(palette).toBeHidden()
    await expect(presenceOrb(page)).toHaveAttribute('data-presence', 'thinking')
    await expect(presenceOrb(page)).toHaveAttribute('aria-label', /Pensando/)
    await waitForUiIdle(page)
    await page.screenshot({ path: artifactPath('before-stuck-thinking.png') })

    writeArtifact('before-cross-session-recall-state', {
      phase: PHASE,
      namedConversationTitle: NAMED_TITLE,
      namedConversationActive: false,
      crossSessionHit: false,
      sessionLabelVisible: false,
      hudPresenceAfterRecall: await presenceOrb(page).getAttribute('data-presence'),
      hudStuckThinking: true,
      seededConversations: true,
      seededMemory: true,
      seededPerson: true,
    })
    writeArtifact('recall-state', {
      phase: PHASE,
      seededConversations: true,
      seededMemory: true,
      seededPerson: true,
      recallGroups: false,
    })
    return
  }

  expect(seeded.namedSessionId).not.toBe(seeded.mainSessionId)
  await expect(presenceOrb(page)).not.toHaveAttribute('data-presence', /^(thinking|acting)$/)

  const palette = await searchPalette(page, PERSON)
  await expect(palette.locator('[data-group="Conversas"]')).toBeVisible({ timeout: 15_000 })
  await expect(palette.locator('[data-group="Memórias"]')).toBeVisible()
  await expect(palette.locator('[data-group="Pessoas"]')).toBeVisible()
  await expect(palette.locator('[data-group="Conversas"]')).toContainText(TERM)
  await expect(palette.locator('[data-group="Memórias"]')).toContainText(TERM)
  await expect(palette.locator('[data-group="Pessoas"]')).toContainText(PERSON)
  await waitForUiIdle(page)
  await page.screenshot({ path: artifactPath('after-recall-palette.png') })

  // Conversation hit: opens history filtered by the term with the exact hit highlighted.
  await palette.locator('[data-group="Conversas"]').getByRole('button').first().click()
  const history = page.locator('[role="dialog"][aria-labelledby="chat-history-title"]')
  await expect(history).toBeVisible()
  const searchInput = history.getByRole('textbox', { name: 'Buscar mensagens' })
  await expect(searchInput).toHaveValue(PERSON)
  const target = history.locator('[data-recall-target="true"]')
  await expect(target).toBeVisible({ timeout: 15_000 })
  await expect(target.locator('mark')).toContainText(PERSON)
  await waitForUiIdle(page)
  await page.screenshot({ path: artifactPath('after-recall-jump.png') })

  await history.getByTitle('Fechar').click()
  await expect(history).toBeHidden()

  // Cross-session hit: the phrase lives in the named conversation, not the active one; the hit is
  // labeled with that conversation's title and the recall leaves the HUD idle.
  const namedPalette = await searchPalette(page, NAMED_QUERY)
  const namedGroup = namedPalette.locator('[data-group="Conversas"]')
  await expect(namedGroup).toBeVisible({ timeout: 15_000 })
  await expect(namedGroup).toContainText(NAMED_QUERY)
  await expect(namedGroup).toContainText(NAMED_TITLE)
  await expect(namedPalette.locator('[data-group="Memórias"]')).toBeVisible()
  await expect(presenceOrb(page)).not.toHaveAttribute('data-presence', /^(thinking|acting)$/)
  await expect(presenceOrb(page)).not.toHaveAttribute('aria-label', /Pensando/)
  await waitForUiIdle(page)
  await page.screenshot({ path: artifactPath('after-cross-session-recall.png') })

  await namedGroup.getByRole('button').first().click()
  await expect(history).toBeVisible()
  await expect(searchInput).toHaveValue(NAMED_QUERY)
  const activeSessionButton = history.getByRole('button', { name: NAMED_TITLE, exact: true })
  await expect(activeSessionButton).toHaveAttribute('aria-current', 'true', { timeout: 15_000 })
  const namedTarget = history.locator('[data-recall-target="true"]')
  await expect(namedTarget).toBeVisible({ timeout: 15_000 })
  await expect(namedTarget).toContainText(NAMED_QUERY)
  await expect(namedTarget.locator('mark')).toContainText(NAMED_QUERY)
  const targetMessageId = await namedTarget.getAttribute('data-message-id')
  const active = await page.evaluate(async () =>
    (window as unknown as Bridge).electronAPI.runtime.listChatSessions(),
  )
  expect(active.activeSessionId).toBe(seeded.namedSessionId)
  expect(targetMessageId).toBeTruthy()
  await waitForUiIdle(page)
  await page.screenshot({ path: artifactPath('after-cross-session-jump.png') })
  writeArtifact('command-palette-recall-state', {
    phase: PHASE,
    crossSessionHit: true,
    sessionTitle: NAMED_TITLE,
    activeSessionId: active.activeSessionId,
    targetMessageId,
    highlighted: true,
    hudIdleAfterRecall: true,
    hudPresenceAfterRecall: await presenceOrb(page).getAttribute('data-presence'),
  })

  // Back to the main conversation through the session bar, then the existing memory/person flows.
  await history.getByRole('button', { name: 'Conversa principal', exact: true }).click()
  await expect(searchInput).toHaveValue('', { timeout: 15_000 })
  await expect(history.getByText(TURN_ONE)).toBeVisible()
  await history.getByTitle('Fechar').click()
  await expect(history).toBeHidden()

  // Memory hit: opens history filtered by the memory's matching line.
  const memoryPalette = await searchPalette(page, PERSON)
  await expect(memoryPalette.locator('[data-group="Memórias"]')).toBeVisible({ timeout: 15_000 })
  await memoryPalette.locator('[data-group="Memórias"]').getByRole('button').first().click()
  await expect(history).toBeVisible()
  await expect(searchInput).toHaveValue('Hoje joguei Elden Ring com o Bruno.')
  await expect(history.locator('mark').first()).toContainText('Bruno')

  // Person hit: opens the person catalog window on that person's card.
  await history.getByTitle('Fechar').click()
  await expect(history).toBeHidden()
  const personPalette = await searchPalette(page, PERSON)
  await expect(personPalette.locator('[data-group="Pessoas"]')).toBeVisible({ timeout: 15_000 })
  const personWindow = app.waitForEvent('window')
  await personPalette.locator('[data-group="Pessoas"]').getByRole('button').first().click()
  const catalog = await personWindow
  await catalog.waitForLoadState('domcontentloaded')
  await expect(catalog.getByRole('heading', { name: PERSON })).toBeVisible({ timeout: 30_000 })
  await waitForUiIdle(catalog)
  await catalog.screenshot({ path: artifactPath('after-recall-person.png') })

  writeArtifact('recall-state', {
    phase: PHASE,
    groups: ['Conversas', 'Memórias', 'Pessoas'],
    conversationJump: { search: PERSON, highlighted: true },
    crossSessionJump: {
      search: NAMED_QUERY,
      sessionTitle: NAMED_TITLE,
      activeSessionId: active.activeSessionId,
      targetMessageId,
      highlighted: true,
    },
    memoryJump: { search: 'Hoje joguei Elden Ring com o Bruno.', highlighted: true },
    personJump: { card: PERSON },
  })
})
