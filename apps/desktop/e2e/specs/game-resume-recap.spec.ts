import type { Page } from '@playwright/test'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { enableShellChrome } from '../fixtures/shell-chrome'
import { waitForUiIdle } from '../fixtures/settled'
import { callE2eHook, expect, test } from '../fixtures/tauri-app'

type SessionSummary = { gameName?: string; endTime?: string; summary?: string }

type RpcBridge = {
  electronAPI: {
    runtime: { saveSetting: (path: string, value: unknown) => Promise<unknown> }
    shell: {
      pluginRpc: (request: {
        pluginId: string
        method: string
        args?: unknown
      }) => Promise<{ success: boolean; data?: unknown; error?: { message?: string } }>
    }
  }
}

const PHASE: 'before' | 'after' = process.env.EVIDENCE_PHASE === 'before' ? 'before' : 'after'
const GAME = 'Hollow Knight'
const SUMMARY = 'Você derrotou o Hornet e chegou à Cidade das Lágrimas.'
const ANSWER = 'Você parou na Cidade das Lágrimas, depois de derrotar o Hornet. Sem spoilers do resto!'
const ASK_LABEL = 'Onde paramos?'
const ASK_ARIA = 'Perguntar à Mika onde paramos, sem spoilers'
const ASK_PROMPT = 'Onde paramos? Me resume a última sessão deste jogo sem spoilers do que eu ainda não joguei.'

async function saveSetting(page: Page, path: string, value: unknown): Promise<void> {
  await page.evaluate(
    ([key, val]) => (window as unknown as RpcBridge).electronAPI.runtime.saveSetting(key as string, val),
    [path, value],
  )
}

/** Unwraps the native plugin RPC envelope (and the legacy `{ success, data }` inner shape). */
function unwrapRpc(response: { success: boolean; data?: unknown; error?: { message?: string } }): unknown {
  if (!response?.success) throw new Error(response?.error?.message ?? 'plugin RPC failed')
  const data = response.data
  if (data !== null && typeof data === 'object' && 'success' in data) {
    const inner = data as { success: boolean; data?: unknown; error?: string }
    if (!inner.success) throw new Error(inner.error ?? 'plugin RPC failed')
    return inner.data
  }
  return data
}

async function rpc(page: Page, method: string, args?: unknown): Promise<unknown> {
  return page.evaluate(
    async ([rpcMethod, rpcArgs]) => {
      const bridge = (window as unknown as RpcBridge).electronAPI
      return bridge.shell.pluginRpc({ pluginId: 'mika.gamer-companion', method: rpcMethod as string, args: rpcArgs })
    },
    [method, args] as const,
  ).then(unwrapRpc)
}

async function currentSession(page: Page): Promise<SessionSummary | null> {
  return (await rpc(page, 'session-current')) as SessionSummary | null
}

async function sessionList(page: Page): Promise<SessionSummary[]> {
  const list = await rpc(page, 'session-list', { limit: 20 })
  return Array.isArray(list) ? (list as SessionSummary[]) : []
}

/**
 * Real path: the watcher sees a game window, closes the session, the LLM writes the session summary,
 * and the same game is reopened so the watcher computes `previousSessionSummary` from SQLite.
 */
async function seedAndReopenPlayedGame(page: Page, llm: { setReply: (text: string | null) => void }): Promise<void> {
  await callE2eHook(page, 'set-active-window', { title: GAME, owner: 'hollowknight' })
  await expect
    .poll(async () => (await currentSession(page))?.gameName, { timeout: 90_000, intervals: [2_000] })
    .toBe(GAME)

  // The summary is generated right after the session closes; use distinct text so the card can only
  // show what the real LLM summary stored.
  llm.setReply(SUMMARY)
  await callE2eHook(page, 'set-active-window', { title: 'Terminal', owner: 'xterm' })
  await expect
    .poll(async () => (await currentSession(page))?.gameName ?? null, { timeout: 60_000, intervals: [2_000] })
    .toBeNull()
  await expect
    .poll(
      async () => {
        const latest = (await sessionList(page)).find((session) => session.endTime !== undefined)
        return latest?.summary ?? ''
      },
      { timeout: 60_000, intervals: [2_000] },
    )
    .toBe(SUMMARY)

  await callE2eHook(page, 'set-active-window', { title: GAME, owner: 'hollowknight' })
  await expect
    .poll(async () => (await currentSession(page))?.gameName, { timeout: 60_000, intervals: [2_000] })
    .toBe(GAME)
}

test('o HUD de jogo mostra o recap da última sessão com "Onde paramos?" em um clique', async ({ app, llm }) => {
  test.setTimeout(300_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  await enableShellChrome(page)
  await saveSetting(page, 'voice.sttEnabled', false)
  await saveSetting(page, 'gamer-companion.gameWatcherIntervalSeconds', 10)

  await seedAndReopenPlayedGame(page, llm)

  const gameHud = page.locator('[role="status"][aria-label^="Sessão de jogo: Hollow Knight"]')
  const card = page.getByTestId('game-resume-recap')

  if (PHASE === 'before') {
    await expect(gameHud).toBeVisible({ timeout: 30_000 })
    await expect(card).toHaveCount(0)
    await waitForUiIdle(page)
    await page.screenshot({ path: artifactPath('before-game-recap.png') })
    const stored = (await sessionList(page)).find((session) => session.endTime !== undefined)?.summary ?? ''
    expect(stored).toBe(SUMMARY)
    writeArtifact('before-game-recap-state', {
      phase: PHASE,
      game: GAME,
      previousSessionStored: stored,
      recapCardVisible: false,
    })
    return
  }

  await expect(card).toBeVisible({ timeout: 30_000 })
  await expect(card).toContainText('Última sessão')
  await expect(card).toContainText(SUMMARY)
  await expect(card).not.toContainText('- Last session:')
  await expect(card).not.toContainText('- Latest places:')
  await expect(gameHud).toBeVisible({ timeout: 30_000 })
  await waitForUiIdle(page)
  await page.screenshot({ path: artifactPath('after-game-recap.png') })

  llm.setReply(ANSWER)
  const ask = card.getByRole('button', { name: ASK_ARIA, exact: true })
  await expect(ask).toContainText(ASK_LABEL)
  await ask.click()
  const reply = page.getByText(ANSWER).first()
  await expect(reply).toBeVisible({ timeout: 60_000 })
  await page.getByRole('button', { name: 'Fixar balão' }).click({ timeout: 10_000 })
  await expect
    .poll(
      () =>
        llm.requests.some((request) => {
          const body = JSON.stringify(request.body)
          return body.includes(ASK_PROMPT) && body.includes('## Last Time In This Game') && body.includes(SUMMARY)
        }),
      { message: 'o turno do chat levou o recap real do jogo para o prompt do LLM' },
    )
    .toBe(true)
  await waitForUiIdle(page)
  await expect(reply).toBeVisible()
  await page.screenshot({ path: artifactPath('after-recap-followup.png') })

  await card.getByRole('button', { name: 'Dispensar resumo', exact: true }).click()
  await expect(card).toHaveCount(0)

  writeArtifact('game-recap-state', {
    phase: PHASE,
    game: GAME,
    recapCardVisible: true,
    summaryShown: SUMMARY,
    askSentPrompt: ASK_PROMPT,
    llmSawResumeRecap: true,
    reply: ANSWER,
    dismissed: true,
  })
})
