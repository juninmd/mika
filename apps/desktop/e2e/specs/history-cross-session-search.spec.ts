import type { Page } from '@playwright/test'
import type { ElectronShellApi } from '../../src/shared/electron-api-types'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { clickDockButton } from '../fixtures/dock'
import { enableShellChrome } from '../fixtures/shell-chrome'
import { waitForUiIdle } from '../fixtures/settled'
import { expect, test } from '../fixtures/tauri-app'

type Bridge = Window & { electronAPI: ElectronShellApi }

const PHASE: 'before' | 'after' = process.env.EVIDENCE_PHASE === 'before' ? 'before' : 'after'

const MALENIA_TITLE = 'Malenia'
const MALENIA_USER = 'A Malenia é a chefe mais difícil de Elden Ring.'
const MALENIA_REPLY = 'Ela tem duas fases e ataca sem parar.'
const VIAGEM_TITLE = 'Viagem'
const VIAGEM_USER = 'Quero planejar uma viagem para Kyoto.'
const VIAGEM_REPLY = 'Visite o Fushimi Inari ao amanhecer.'
const QUERY = 'Malenia'

type Seeded = {
  maleniaSessionId: string
  viagemSessionId: string
}

async function boot(page: Page) {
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
}

async function send(
  page: Page,
  llm: { setReply: (text: string | null) => void },
  user: string,
  reply: string,
) {
  llm.setReply(reply)
  const result = await page.evaluate(
    (text) => (window as unknown as Bridge).electronAPI.runtime.sendChatMessage(text),
    user,
  )
  expect(result.content).toContain(reply.slice(0, 12))
}

async function seed(page: Page, llm: { setReply: (text: string | null) => void }): Promise<Seeded> {
  const maleniaSessionId = await page.evaluate(
    async (title) => (await (window as unknown as Bridge).electronAPI.runtime.createChatSession(title)).session.id,
    MALENIA_TITLE,
  )
  await send(page, llm, MALENIA_USER, MALENIA_REPLY)
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          const history = await (window as unknown as Bridge).electronAPI.runtime.getChatHistory()
          return history.messages.some((message) => message.content.includes('Malenia'))
        }),
      { timeout: 60_000 },
    )
    .toBe(true)

  const viagemSessionId = await page.evaluate(
    async (title) => (await (window as unknown as Bridge).electronAPI.runtime.createChatSession(title)).session.id,
    VIAGEM_TITLE,
  )
  await send(page, llm, VIAGEM_USER, VIAGEM_REPLY)
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          const history = await (window as unknown as Bridge).electronAPI.runtime.getChatHistory()
          return history.messages.some((message) => message.content.includes('Kyoto'))
        }),
      { timeout: 60_000 },
    )
    .toBe(true)

  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          const result = await (window as unknown as Bridge).electronAPI.runtime.searchChatSessions()
          return result.messages.some((message) => message.content.includes('Malenia'))
        }),
      { timeout: 60_000 },
    )
    .toBe(true)
  return { maleniaSessionId, viagemSessionId }
}

async function openHistory(page: Page) {
  await clickDockButton(page, 'Histórico (Ctrl+Shift+H)')
  const dialog = page.locator('[role="dialog"][aria-labelledby="chat-history-title"]')
  await expect(dialog).toBeVisible()
  return dialog
}

test('busca no histórico em todas as conversas e salta para a mensagem encontrada', async ({ app, llm }) => {
  test.setTimeout(300_000)
  const page = await app.firstWindow()
  await boot(page)
  const seeded = await seed(page, llm)
  expect(seeded.maleniaSessionId).not.toBe(seeded.viagemSessionId)

  const dialogue = await openHistory(page)
  await expect(dialogue.getByText(VIAGEM_USER)).toBeVisible({ timeout: 30_000 })
  const input = dialogue.getByRole('textbox', { name: 'Buscar mensagens' })
  await input.fill(QUERY)

  if (PHASE === 'before') {
    await expect(dialogue.getByRole('button', { name: 'Todas' })).toHaveCount(0)
    await expect(dialogue.getByRole('button', { name: 'Esta conversa' })).toHaveCount(0)
    await expect(dialogue.getByText('0 resultados')).toBeVisible()
    await expect(dialogue.getByText(MALENIA_USER)).toHaveCount(0)
    await waitForUiIdle(page)
    await page.screenshot({ path: artifactPath('before-history-search.png') })
    writeArtifact('before-history-cross-session-search-state', {
      phase: PHASE,
      activeSessionTitle: VIAGEM_TITLE,
      query: QUERY,
      scopeToggleVisible: false,
      hitCount: 0,
      crossSessionHit: false,
    })
    return
  }

  const scopeThis = dialogue.getByRole('button', { name: 'Esta conversa' })
  const scopeAll = dialogue.getByRole('button', { name: 'Todas' })
  await expect(scopeThis).toHaveAttribute('aria-pressed', 'true')
  await expect(scopeAll).toHaveAttribute('aria-pressed', 'false')
  await expect(scopeAll).toHaveAttribute('title', /50/)

  await scopeAll.click()
  await expect(scopeAll).toHaveAttribute('aria-pressed', 'true')
  await expect(dialogue.getByText('1 resultado')).toBeVisible({ timeout: 15_000 })
  const hit = dialogue.locator('article').filter({ hasText: MALENIA_USER }).first()
  await expect(hit).toBeVisible()
  const badge = dialogue.getByRole('button', { name: `Conversa: ${MALENIA_TITLE}` })
  await expect(badge).toBeVisible()
  await waitForUiIdle(page)
  await page.screenshot({ path: artifactPath('after-history-search-all.png') })

  await badge.click()
  await expect(dialogue.getByRole('button', { name: MALENIA_TITLE, exact: true })).toHaveAttribute(
    'aria-current',
    'true',
    { timeout: 15_000 },
  )
  await expect(input).toHaveValue(QUERY)
  await expect(scopeThis).toHaveAttribute('aria-pressed', 'true')
  const target = dialogue.locator('[data-recall-target="true"]')
  await expect(target).toBeVisible({ timeout: 15_000 })
  await expect(target).toContainText(MALENIA_USER)
  await expect(target.locator('mark')).toContainText(QUERY)
  const targetMessageId = await target.getAttribute('data-message-id')
  expect(targetMessageId).toBeTruthy()
  const active = await page.evaluate(async () =>
    (window as unknown as Bridge).electronAPI.runtime.listChatSessions(),
  )
  expect(active.activeSessionId).toBe(seeded.maleniaSessionId)
  await waitForUiIdle(page)
  await page.screenshot({ path: artifactPath('after-history-jump.png') })
  writeArtifact('history-cross-session-search-state', {
    phase: PHASE,
    query: QUERY,
    scopeToggle: ['Esta conversa', 'Todas'],
    scopeAllTitle: await scopeAll.getAttribute('title'),
    crossSessionHit: true,
    badgeTitle: MALENIA_TITLE,
    hitCount: 1,
    activeSessionTitle: MALENIA_TITLE,
    activeSessionId: active.activeSessionId,
    targetMessageId,
    jumpedToTarget: active.activeSessionId === seeded.maleniaSessionId,
    highlighted: true,
  })
})
