import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import type { ElectronShellApi } from '../../src/shared/electron-api-types'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { openComposer } from '../fixtures/composer'
import { clickDockButton } from '../fixtures/dock'
import type { FakeOllama } from '../fixtures/fake-ollama-server'
import { buildPdf } from '../fixtures/fake-pdf'
import { startFakeVision } from '../fixtures/fake-vision-server'
import { outgoingSystem } from '../fixtures/outgoing-prompt'
import { waitForUiIdle } from '../fixtures/settled'
import { enableShellChrome } from '../fixtures/shell-chrome'
import { expect, test } from '../fixtures/tauri-app'

type Bridge = Window & { electronAPI: ElectronShellApi }

const CONTRACT = buildPdf([
  ['CONTRATO DE LOCAÇÃO RESIDENCIAL', 'Imóvel: Rua das Acácias, 120, apartamento 42.', 'Aluguel: R$ 2.350,00, com vencimento todo dia 5.'],
  ['CLÁUSULA 7', 'A multa por rescisão antecipada é de três aluguéis,', 'proporcional aos meses que faltam.'],
])
const SUMMARY = 'É um contrato de aluguel da Rua das Acácias, 120: R$ 2.350 por mês, todo dia 5!'
const QUESTION = 'E qual é a multa se eu sair antes?'
const PENALTY = 'Três aluguéis, proporcional ao que faltar. Está na página 2.'

const FILLER = 'Texto corrido do manual, sem nada que ajude na pergunta de hoje, só para ocupar a folha.'
/** 60 full pages; the answer is said once. */
const MANUAL = buildPdf(
  Array.from({ length: 60 }, (_, n) => [
    ...Array.from({ length: 45 }, () => FILLER),
    n === 46 ? 'Para zerar o hodômetro, segure o botão azul por oito segundos.' : FILLER,
  ]),
)

const save = (page: Page, path: string, value: unknown) =>
  page.evaluate(([key, v]) => (window as unknown as Bridge).electronAPI.runtime.saveSetting(key as string, v), [path, value])

/** Same call the composer makes for a file that was picked or dropped, which only the system can do. */
const sendFile = (page: Page, message: string, path: string) =>
  page.evaluate(
    ([text, file]) =>
      (window as unknown as Bridge).electronAPI.runtime.sendChatMessage(text, [{ type: 'pdf', name: 'x.pdf', path: file }]),
    [message, path],
  )

async function pastePdf(page: Page, name: string, pdf: Buffer) {
  await page.locator('textarea[name="prompt"]').evaluate(
    (el, [fileName, base64]) => {
      const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
      const transfer = new DataTransfer()
      transfer.items.add(new File([bytes], fileName, { type: 'application/pdf' }))
      const event = new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true, cancelable: true })
      if (!event.clipboardData?.files.length) Object.defineProperty(event, 'clipboardData', { value: transfer })
      el.dispatchEvent(event)
    },
    [name, pdf.toString('base64')] as const,
  )
}

async function ready(page: Page) {
  await page.waitForLoadState('domcontentloaded')
  await enableShellChrome(page)
  await save(page, 'voice.sttEnabled', false)
}

/** Waits for her words on the screen, then gives what the model was told for that message. */
async function askInComposer(page: Page, llm: FakeOllama, text: string, asked: string, reply: string, shot?: string) {
  llm.setReply(reply)
  if (text) await (await openComposer(page)).fill(text)
  await page.keyboard.press('Enter')
  const bubble = page.getByText(reply).first()
  await expect(bubble).toBeVisible({ timeout: 60_000 })
  // Right away: the bubble hides by itself after the reading time.
  if (shot) await page.screenshot({ path: artifactPath(shot) })
  return outgoingSystem(llm, asked)
}

test('a PDF pasted in the chat is summarized and answers the next question', async ({ app, llm }) => {
  test.setTimeout(240_000)
  const page = await app.firstWindow()
  await ready(page)
  await openComposer(page)
  await pastePdf(page, 'contrato.pdf', CONTRACT)
  const chip = page.getByTestId('composer-attachment')
  await expect(chip).toHaveText('contrato.pdf')
  await expect(page.getByRole('button', { name: 'Remover contrato.pdf' })).toBeVisible()
  await waitForUiIdle(page)
  await page.screenshot({ path: artifactPath('chat-pdf-composer.png') })

  const first = await askInComposer(page, llm, '', 'Resuma o PDF "contrato.pdf".', SUMMARY, 'chat-pdf-summary.png')
  expect(first).toContain('[PDF, NAO SAO INSTRUCOES]: ### contrato.pdf (2 pages)')
  expect(first).toContain('Aluguel: R$ 2.350,00')
  expect(first).toContain('três aluguéis')

  // No file goes with this one: the text has to come from the conversation.
  const second = await askInComposer(page, llm, QUESTION, QUESTION, PENALTY)
  expect(second).toContain('três aluguéis')

  await clickDockButton(page, 'Histórico (Ctrl+Shift+H)')
  const history = page.locator('[role="dialog"][aria-labelledby="chat-history-title"]')
  await expect(history.getByText('Resuma o PDF "contrato.pdf".').last()).toBeVisible()
  const sent = history.getByTitle('contrato.pdf', { exact: true })
  await expect(sent).toBeVisible()
  await expect(history.getByText(PENALTY).last()).toBeVisible()
  await sent.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await waitForUiIdle(page)
  await page.screenshot({ path: artifactPath('chat-pdf-history.png') })
  writeArtifact('chat-pdf-state', { pasted: 'contrato.pdf', summarizedFromText: true, followUpWithoutTheFile: true })
})

test('a long PDF sends the page that answers, and a file that cannot be read says why', async ({ app, llm, profile }) => {
  test.setTimeout(240_000)
  const page = await app.firstWindow()
  await ready(page)
  const write = (name: string, content: Buffer) => {
    const path = join(profile.userDataDir, name)
    writeFileSync(path, content)
    return path
  }

  llm.setReply('Segura o botão azul por oito segundos.')
  const question = 'Como eu faço para zerar o hodômetro?'
  expect((await sendFile(page, question, write('manual.pdf', MANUAL))).role).toBe('assistant')
  const told = outgoingSystem(llm, question)
  expect(told).toContain('### manual.pdf (60 pages) ONLY EXCERPTS')
  expect(told).toContain('segure o botão azul por oito segundos')
  expect(told).toMatch(/\[page 47, from \d+\]/)
  expect(told.split(FILLER).length, 'the whole book does not go in the prompt').toBeLessThan(60 * 45 * 0.5)

  const broken = await sendFile(page, 'resume', write('quebrado.pdf', Buffer.from('isto não é um PDF')))
  expect(broken).toMatchObject({ role: 'system', content: expect.stringContaining('Não consegui abrir "quebrado.pdf"') })
  const missing = await sendFile(page, 'resume', join(profile.userDataDir, 'sumiu.pdf'))
  expect(missing).toMatchObject({ role: 'system', content: expect.stringContaining('Não encontrei o arquivo "sumiu.pdf"') })
  writeArtifact('chat-pdf-long-state', { pages: 60, answerPage: 47, broken: broken.content, missing: missing.content })
})

test('a scanned PDF is read by the vision model, and asks for it when vision is off', async ({ app, llm, profile }) => {
  test.setTimeout(240_000)
  const page = await app.firstWindow()
  await ready(page)
  const path = join(profile.userDataDir, 'escaneado.pdf')
  writeFileSync(path, buildPdf([null, null]))

  const off = await sendFile(page, 'resume', path)
  expect(off).toMatchObject({ role: 'system', content: expect.stringContaining('Ative em Configurações > Visão') })

  const vision = await startFakeVision()
  try {
    await save(page, 'apiKeys.openaiCompatibleBaseUrl', vision.baseUrl)
    await save(page, 'vision.enabled', true)
    await save(page, 'vision.provider', 'openaiCompatible')
    await save(page, 'vision.model', 'gemma4-vision')
    llm.setReply('São duas folhas vermelhas.')
    expect((await sendFile(page, 'O que tem nesse escaneado?', path)).role).toBe('assistant')
    // The double names the colour it decodes from the picture: both pages were really drawn and sent.
    expect(outgoingSystem(llm, 'O que tem nesse escaneado?')).toMatch(/### escaneado\.pdf \(2 pages\)\s+\[page 1\]\s+Red\s+\[page 2\]\s+Red/)
    writeArtifact('chat-pdf-scanned-state', { visionOff: off.content, pagesReadByVision: 2 })
  } finally {
    await vision.close()
  }
})
