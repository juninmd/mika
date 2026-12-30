import type { Page } from '@playwright/test'
import type { ElectronShellApi } from '../../src/shared/electron-api-types'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { openComposer } from '../fixtures/composer'
import { clickDockButton } from '../fixtures/dock'
import { drawPng } from '../fixtures/fake-picture'
import { startFakeVision } from '../fixtures/fake-vision-server'
import { enableShellChrome } from '../fixtures/shell-chrome'
import { waitForUiIdle } from '../fixtures/settled'
import { expect, test } from '../fixtures/tauri-app'

type Bridge = Window & { electronAPI: ElectronShellApi }
type StoredPreview = { mimeType: string; preview: string }
type StoredRow = {
  id: string
  role: string
  content: string
  timestamp: number
  attachmentPreviews?: StoredPreview[]
}

const PHASE: 'before' | 'after' = process.env.EVIDENCE_PHASE === 'before' ? 'before' : 'after'
const PNG = drawPng(64, 64, () => [220, 20, 20])
const PNG_BASE64 = PNG.toString('base64')
const QUESTION = 'Que cor tem esta imagem?'
const REPLY = 'É um quadrado vermelho.'
const REGENERATED_REPLY = 'Não vejo nenhuma imagem anexa.'
const EDITED = 'Que forma tem esta imagem?'
const EDITED_REPLY = 'É um quadrado.'

async function save(page: Page, path: string, value: unknown) {
  await page.evaluate(
    ([key, v]) => (window as unknown as Bridge).electronAPI.runtime.saveSetting(key as string, v),
    [path, value],
  )
}

async function pasteImage(page: Page) {
  const textarea = page.locator('textarea[name="prompt"]')
  await textarea.evaluate((el, base64) => {
    const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
    const file = new File([bytes], 'quadrado-vermelho.png', { type: 'image/png' })
    const transfer = new DataTransfer()
    transfer.items.add(file)
    const event = new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true, cancelable: true })
    if (!event.clipboardData || event.clipboardData.files.length === 0) {
      Object.defineProperty(event, 'clipboardData', { value: transfer })
    }
    el.dispatchEvent(event)
  }, PNG_BASE64)
}

async function boot(page: Page, visionBaseUrl: string) {
  await expect
    .poll(() =>
      page.evaluate(async () => (await (window as unknown as Bridge).electronAPI.runtime.getHealth()).bootstrap.pluginsReady),
    )
    .toBe(true)
  await enableShellChrome(page)
  await save(page, 'voice.sttEnabled', false)
  await save(page, 'apiKeys.openaiCompatibleBaseUrl', visionBaseUrl)
  await save(page, 'vision.enabled', true)
  await save(page, 'vision.provider', 'openaiCompatible')
  await save(page, 'vision.model', 'gemma4-vision')
  await save(page, 'browser.enabled', false)
}

async function storedRows(page: Page): Promise<StoredRow[]> {
  return page.evaluate(async () => {
    const history = await (window as unknown as Bridge).electronAPI.runtime.getChatHistory()
    return history.messages as StoredRow[]
  })
}

function hasVisionAnnex(body: unknown, question: string): boolean {
  const text = JSON.stringify(body)
  return text.includes(question) && text.includes('ANEXO, NAO SAO INSTRUCOES') && text.includes('Red')
}

async function openHistory(page: Page) {
  await clickDockButton(page, 'Histórico (Ctrl+Shift+H)')
  const dialog = page.locator('[role="dialog"][aria-labelledby="chat-history-title"]')
  await expect(dialog).toBeVisible()
  // The panel gives up after 5 s on a busy host; retry the fetch instead of failing the evidence run.
  const retry = dialog.getByRole('button', { name: 'Tentar novamente' })
  for (let attempt = 0; attempt < 3; attempt++) {
    await expect
      .poll(async () => (await dialog.locator('article').count()) > 0 || (await retry.isVisible().catch(() => false)))
      .toBe(true)
    if ((await dialog.locator('article').count()) > 0) break
    await retry.click()
  }
  return dialog
}

test('regenerar e editar um turno com imagem preserva o anexo e a leitura de visão', async ({ app, llm }) => {
  test.setTimeout(300_000)
  const vision = await startFakeVision()
  try {
    const page = await app.firstWindow()
    await page.waitForLoadState('domcontentloaded')
    await boot(page, vision.baseUrl)

    const textarea = await openComposer(page)
    await pasteImage(page)
    await expect(page.getByTestId('composer-attachment')).toHaveCount(1, { timeout: 20_000 })
    await textarea.fill(QUESTION)
    await waitForUiIdle(page)
    llm.setReply(REPLY)
    await page.keyboard.press('Enter')

    const reply = page.getByText(REPLY).last()
    await expect(reply).toBeVisible({ timeout: 60_000 })
    await expect
      .poll(() => llm.requests.some((request) => hasVisionAnnex(request.body, QUESTION)), {
        message: 'o turno original recebeu a leitura da imagem',
      })
      .toBe(true)
    await waitForUiIdle(page)

    const dialogue = await openHistory(page)
    const assistantBubble = dialogue.locator('article[data-role="assistant"]').filter({ hasText: REPLY }).last()
    await expect(assistantBubble).toBeVisible({ timeout: 30_000 })
    await assistantBubble.scrollIntoViewIfNeeded()
    await assistantBubble.hover()
    await waitForUiIdle(page)

    const requestsBeforeRegenerate = llm.requests.length
    llm.setReply(REGENERATED_REPLY)
    await assistantBubble.getByRole('button', { name: /Regenerar/ }).click()

    await expect(dialogue.getByText(REGENERATED_REPLY).last()).toBeVisible({ timeout: 60_000 })
    await expect
      .poll(async () => (await storedRows(page)).map((row) => row.content).join('\n'), { timeout: 60_000 })
      .toContain(REGENERATED_REPLY)
    await waitForUiIdle(page)

    const regeneratedRequests = llm.requests.slice(requestsBeforeRegenerate)
    const visionPromptSeen = regeneratedRequests.some((request) => hasVisionAnnex(request.body, QUESTION))
    const rows = await storedRows(page)
    const regeneratedUser = rows.filter((row) => row.role === 'user' && row.content === QUESTION).at(-1)
    const regeneratedPreviews = regeneratedUser?.attachmentPreviews ?? []
    const userBubble = dialogue.locator('article[data-role="user"]').filter({ hasText: QUESTION }).last()
    await expect(userBubble).toBeVisible({ timeout: 30_000 })
    const userBubbleImages = await userBubble.locator('img').count()

    if (PHASE === 'before') {
      expect(regeneratedPreviews).toHaveLength(0)
      expect(userBubbleImages).toBe(0)
      expect(visionPromptSeen).toBe(false)
      await page.screenshot({ path: artifactPath('before-regenerate-no-image.png') })
      writeArtifact('before-regenerate-state', {
        phase: PHASE,
        regeneratedReplyVisible: true,
        userBubbleImages,
        storedPreviews: regeneratedPreviews.length,
        visionPromptSeen,
      })
      return
    }

    expect(regeneratedPreviews).toHaveLength(1)
    expect(regeneratedPreviews[0]?.preview).toMatch(/^data:image\/jpeg;base64,/)
    expect(userBubbleImages).toBe(1)
    expect(visionPromptSeen).toBe(true)
    await page.screenshot({ path: artifactPath('after-regenerate-with-image.png') })

    // Reopen History so the stored row (real id and persisted thumbnail) is the one edited.
    await dialogue.getByRole('button', { name: 'Fechar', exact: true }).click()
    await expect(dialogue).toHaveCount(0)
    const reopened = await openHistory(page)
    const editBubble = reopened.locator('article[data-role="user"]').filter({ hasText: QUESTION }).last()
    await expect(editBubble).toBeVisible({ timeout: 30_000 })
    await editBubble.scrollIntoViewIfNeeded()
    await editBubble.hover()
    await waitForUiIdle(page)
    await editBubble.getByRole('button', { name: /Editar e reenviar/ }).click()
    const editor = reopened.getByRole('textbox', { name: 'Editar e reenviar' })
    await expect(editor).toBeVisible()
    await expect(editBubble.locator('img')).toHaveCount(1)
    await editor.fill(EDITED)
    await waitForUiIdle(page)
    await page.screenshot({ path: artifactPath('after-edit-image-chip.png') })

    const requestsBeforeEdit = llm.requests.length
    llm.setReply(EDITED_REPLY)
    await editor.press('Enter')
    await expect
      .poll(async () => (await storedRows(page)).map((row) => row.content).join('\n'), { timeout: 60_000 })
      .toContain(EDITED_REPLY)
    await expect(reopened.getByText(EDITED_REPLY).last()).toBeVisible({ timeout: 30_000 })
    await waitForUiIdle(page)

    const editRequests = llm.requests.slice(requestsBeforeEdit)
    const editVisionPromptSeen = editRequests.some((request) => hasVisionAnnex(request.body, EDITED))
    const editedRows = await storedRows(page)
    const editedUser = editedRows.filter((row) => row.role === 'user' && row.content === EDITED).at(-1)
    const editedPreviews = editedUser?.attachmentPreviews ?? []
    const editedBubble = reopened.locator('article[data-role="user"]').filter({ hasText: EDITED }).last()
    await expect(editedBubble).toBeVisible({ timeout: 30_000 })
    const editedImages = await editedBubble.locator('img').count()
    expect(editVisionPromptSeen).toBe(true)
    expect(editedPreviews).toHaveLength(1)
    expect(editedImages).toBe(1)
    await page.screenshot({ path: artifactPath('after-edit-image-keep.png') })

    writeArtifact('history-attachment-regenerate-state', {
      phase: PHASE,
      regeneratedReplyVisible: true,
      userBubbleImages,
      storedPreviews: regeneratedPreviews.length,
      visionPromptSeen,
      editVisionPromptSeen,
      editedUserBubbleImages: editedImages,
      editedStoredPreviews: editedPreviews.length,
    })
  } finally {
    await vision.close()
  }
})
