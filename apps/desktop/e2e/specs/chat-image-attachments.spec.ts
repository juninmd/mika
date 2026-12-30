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
type ChatAttachment = { type: 'image'; mimeType: 'image/png'; data: string }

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

test('chat accepts pasted images and Mika answers from the real vision reading', async ({ app, llm }) => {
  test.setTimeout(240_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  await enableShellChrome(page)
  await save(page, 'voice.sttEnabled', false)

  if (PHASE === 'before') {
    const textarea = await openComposer(page)
    await expect(page.getByTestId('composer-attach')).toHaveCount(0)
    await expect(page.getByTestId('composer-attachments')).toHaveCount(0)
    await pasteImage(page)
    await expect(page.getByTestId('composer-attachments')).toHaveCount(0)
    await waitForUiIdle(page)
    await page.screenshot({ path: artifactPath('before-attachment-rejected.png') })

    const rejected = await page.evaluate(
      (attachment) =>
        (
          window as unknown as Bridge
        ).electronAPI.runtime.sendChatMessage('', [attachment as unknown as ChatAttachment]),
      { type: 'image', mimeType: 'image/png', data: PNG_BASE64 },
    )
    expect(rejected.role).toBe('system')
    expect(rejected.content).toContain('Anexos ainda não são suportados')
    await expect(textarea).toBeVisible()
    writeArtifact('chat-attachments-state', {
      phase: PHASE,
      attachControl: false,
      pastedImageAccepted: false,
      rejection: rejected.content,
    })
    return
  }

  const vision = await startFakeVision()
  try {
    await save(page, 'apiKeys.openaiCompatibleBaseUrl', vision.baseUrl)
    await save(page, 'vision.enabled', true)
    await save(page, 'vision.provider', 'openaiCompatible')
    await save(page, 'vision.model', 'gemma4-vision')
    await save(page, 'browser.enabled', false)
    llm.setReply(REPLY)

    const textarea = await openComposer(page)
    await expect(page.getByTestId('composer-attach')).toBeVisible()

    await pasteImage(page)
    const chips = page.getByTestId('composer-attachment')
    await expect(chips).toHaveCount(1)
    await expect(chips.locator('img')).toHaveAttribute('src', /^data:image\/jpeg;base64,/)
    await expect(page.getByRole('button', { name: 'Remover imagem 1' })).toBeVisible()

    // Remove and paste again: the chip's remove button really drops the attachment.
    await page.getByTestId('composer-remove-attachment').click()
    await expect(chips).toHaveCount(0)
    await pasteImage(page)
    await expect(chips).toHaveCount(1)

    await textarea.fill(QUESTION)
    await waitForUiIdle(page)
    await page.screenshot({ path: artifactPath('after-attachment-composer.png') })

    await page.keyboard.press('Enter')
    const reply = page.getByText(REPLY).first()
    await expect(reply).toBeVisible({ timeout: 60_000 })
    // Hovering pauses the bubble's reading-time auto-hide so the evidence shows her answer.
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
    await page.screenshot({ path: artifactPath('after-attachment-reply.png') })

    await clickDockButton(page, 'Histórico (Ctrl+Shift+H)')
    const history = page.locator('[role="dialog"][aria-labelledby="chat-history-title"]')
    await expect(history).toBeVisible()
    await expect(history.getByText(QUESTION).last()).toBeVisible()
    await expect(history.getByText(REPLY).last()).toBeVisible()
    await waitForUiIdle(page)
    await page.screenshot({ path: artifactPath('after-attachment-history.png') })

    writeArtifact('chat-attachments-state', {
      phase: PHASE,
      attachControl: true,
      pastedImageAccepted: true,
      removedAndRepasted: true,
      untrustedAttachmentInjected: true,
      reply: REPLY,
    })
  } finally {
    await vision.close()
  }
})
