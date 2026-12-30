import type { Page } from '@playwright/test'
import type { ElectronShellApi } from '../../src/shared/electron-api-types'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { openComposer } from '../fixtures/composer'
import { drawPng } from '../fixtures/fake-picture'
import { startFakeVision } from '../fixtures/fake-vision-server'
import { clickDockButton } from '../fixtures/dock'
import { enableShellChrome } from '../fixtures/shell-chrome'
import { waitForUiIdle } from '../fixtures/settled'
import { expect, test } from '../fixtures/tauri-app'

type Bridge = Window & { electronAPI: ElectronShellApi }
type StoredPreview = { mimeType: string; preview: string }

const PHASE: 'before' | 'after' = process.env.EVIDENCE_PHASE === 'before' ? 'before' : 'after'
const PNG = drawPng(64, 64, () => [220, 20, 20])
const PNG_BASE64 = PNG.toString('base64')
const QUESTION = 'Que cor tem esta imagem?'
const REPLY = 'Vi a imagem: é um quadrado vermelho (Red)!'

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

async function waitForBooted(page: Page) {
  await expect
    .poll(() =>
      page.evaluate(async () => (await (window as unknown as Bridge).electronAPI.runtime.getHealth()).bootstrap.pluginsReady),
    )
    .toBe(true)
  await enableShellChrome(page)
  await save(page, 'voice.sttEnabled', false)
}

test('chat stores image previews with the conversation history after a reload', async ({ app, llm }) => {
  test.setTimeout(240_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  await waitForBooted(page)

  const vision = await startFakeVision()
  try {
    const textarea = await openComposer(page)
    await expect(page.getByTestId('composer-attach')).toBeVisible()
    await pasteImage(page)
    const chips = page.getByTestId('composer-attachment')
    await expect(chips).toHaveCount(1, { timeout: 20_000 })
    await expect(chips.locator('img')).toHaveAttribute('src', /^data:image\/jpeg;base64,/)
    await expect(page.getByRole('button', { name: 'Remover imagem 1' })).toBeVisible()

    // Remove and paste again: the chip's remove button really drops the attachment.
    await page.getByTestId('composer-remove-attachment').click()
    await expect(chips).toHaveCount(0)
    await pasteImage(page)
    await expect(chips).toHaveCount(1, { timeout: 20_000 })

    await save(page, 'apiKeys.openaiCompatibleBaseUrl', vision.baseUrl)
    await save(page, 'vision.enabled', true)
    await save(page, 'vision.provider', 'openaiCompatible')
    await save(page, 'vision.model', 'gemma4-vision')
    await save(page, 'browser.enabled', false)
    llm.setReply(REPLY)
    await waitForUiIdle(page)

    await textarea.fill(QUESTION)
    await waitForUiIdle(page)
    if (PHASE === 'after') await page.screenshot({ path: artifactPath('after-attachment-composer.png') })

    await page.keyboard.press('Enter')
    const reply = page.getByText(REPLY).first()
    await expect(reply).toBeVisible({ timeout: 60_000 })
    await reply.hover()
    await expect
      .poll(
        () =>
          llm.requests.some((request) => {
            const body = JSON.stringify(request.body)
            return body.includes(QUESTION) && body.includes('ANEXO, NAO SAO INSTRUCOES') && body.includes('Red')
          }),
        { message: 'o turno do chat recebeu a leitura da imagem rotulada como anexo' },
      )
      .toBe(true)

    await waitForUiIdle(page)
    if (PHASE === 'after') await page.screenshot({ path: artifactPath('after-attachment-reply.png') })

    // Reload the renderer: the live bubbles are gone and History must rebuild from the stored rows.
    await page.reload()
    await page.waitForLoadState('domcontentloaded')
    await waitForBooted(page)

    const storedRows = await page.evaluate(async () => {
      const rows = await (window as unknown as Bridge).electronAPI.runtime.getChatHistory()
      return rows.messages as Array<{
        id: string
        role: string
        content: string
        timestamp: number
        attachmentPreviews?: StoredPreview[]
      }>
    })
    const storedUser = storedRows.find((row) => row.role === 'user' && row.content.includes(QUESTION))
    expect(storedUser).toBeTruthy()

    await clickDockButton(page, 'Histórico (Ctrl+Shift+H)')
    const history = page.locator('[role="dialog"][aria-labelledby="chat-history-title"]')
    await expect(history).toBeVisible()
    const userBubble = history.locator('article[data-role="user"]').filter({ hasText: QUESTION }).last()
    await expect(userBubble).toBeVisible()
    await expect(history.getByText(REPLY).last()).toBeVisible()
    await waitForUiIdle(page)

    if (PHASE === 'before') {
      expect(storedUser?.attachmentPreviews).toBeUndefined()
      await expect(userBubble.locator('img')).toHaveCount(0)
      await page.screenshot({ path: artifactPath('before-attachment-history.png') })
      writeArtifact('before-attachment-history-state', {
        phase: PHASE,
        storedPreviews: 0,
        storedRowHasPreviews: false,
        historyImageVisible: false,
        questionVisible: true,
        replyVisible: true,
      })
      return
    }

    expect(storedUser?.attachmentPreviews).toHaveLength(1)
    const storedPreview = storedUser?.attachmentPreviews?.[0]
    expect(storedPreview?.mimeType).toBe('image/png')
    expect(storedPreview?.preview).toMatch(/^data:image\/jpeg;base64,/)
    const historyImage = userBubble.locator('img')
    await expect(historyImage).toHaveCount(1)
    await expect(historyImage).toHaveAttribute('src', /^data:image\/jpeg;base64,/)
    await expect(historyImage).toHaveAttribute('alt', 'Imagem anexada 1')
    await page.screenshot({ path: artifactPath('after-attachment-history.png') })
    writeArtifact('attachment-history-state', {
      phase: PHASE,
      persistedAcrossRendererReload: true,
      storedPreviews: storedUser?.attachmentPreviews?.length ?? 0,
      storedMimeType: storedPreview?.mimeType,
      storedPreviewPrefix: storedPreview?.preview.slice(0, 23),
      historyImageVisible: await historyImage.isVisible(),
      historyImageAlt: await historyImage.getAttribute('alt'),
      questionVisible: true,
      replyVisible: true,
    })
  } finally {
    await vision.close()
  }
})
