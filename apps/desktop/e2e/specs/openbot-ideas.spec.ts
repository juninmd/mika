import { createHmac } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { createServer, type IncomingHttpHeaders } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import type { ElectronShellApi } from '../../src/shared/electron-api-types'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { openComposer } from '../fixtures/composer'
import { clickDockButton } from '../fixtures/dock'
import { expect, test } from '../fixtures/tauri-app'

type Bridge = Window & { electronAPI: ElectronShellApi }

// Ideias trazidas do OpenBot, no app real: a aba Integrações liga a API local (chamada por HTTP de
// fora do app) e um webhook assinado; um tema por arquivo JSON aparece em Aparência; e o atalho
// /tela abre o recorte com tarja e responde pela Mika.

async function openSettings(page: Page, search: string): Promise<Page> {
  const settingsPromise = page.context().waitForEvent('page')
  await clickDockButton(page, 'Configurações')
  const settings = await settingsPromise
  await settings.waitForLoadState('domcontentloaded')
  await settings.getByLabel('Abrir paleta de comandos').click()
  await settings.getByLabel('Buscar configurações').fill(search)
  await settings.keyboard.press('Enter')
  return settings
}

type Delivery = { headers: IncomingHttpHeaders; body: string }

async function startReceiver(): Promise<{ url: string; deliveries: Delivery[]; close: () => void }> {
  const deliveries: Delivery[] = []
  const server = createServer((req, res) => {
    let body = ''
    req.on('data', (chunk) => {
      body += chunk
    })
    req.on('end', () => {
      deliveries.push({ headers: req.headers, body })
      res.end('ok')
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  return { url: `http://127.0.0.1:${port}/hook`, deliveries, close: () => server.close() }
}

/** Standard Webhooks: v1,base64(HMAC-SHA256(segredo, "id.timestamp.corpo")). */
function signatureOk(secret: string, delivery: Delivery): boolean {
  const key = Buffer.from(secret.replace(/^whsec_/, ''), 'base64')
  const signed = `${delivery.headers['webhook-id']}.${delivery.headers['webhook-timestamp']}.${delivery.body}`
  return delivery.headers['webhook-signature'] === `v1,${createHmac('sha256', key).update(signed).digest('base64')}`
}

test('Integrações: a API local responde por HTTP e o webhook chega assinado', async ({ app }) => {
  test.setTimeout(300_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  const receiver = await startReceiver()
  try {
    const settings = await openSettings(page, 'Integrações')
    const panel = settings.getByTestId('integrations-panel')
    await expect(panel).toBeVisible({ timeout: 30_000 })
    await settings.getByRole('switch', { name: 'Ligar API' }).click()
    await expect(panel.getByText('Ligado').first()).toBeVisible()

    const view = await settings.evaluate(() => (window as unknown as Bridge).electronAPI.runtime.integrations({ action: 'get' }))
    const token = await settings.evaluate(() => (window as unknown as Bridge).electronAPI.runtime.revealApiToken())
    const base = `http://127.0.0.1:${view.api.port}`
    expect((await fetch(`${base}/v1/health`, { headers: { authorization: `Bearer ${token}` } })).status).toBe(200)
    const wrongToken = await fetch(`${base}/v1/chat`, { method: 'POST', headers: { authorization: 'Bearer errado' }, body: '{"message":"oi"}' })
    expect(wrongToken.status, 'chat needs the right token').toBe(401)
    const fromBrowser = await fetch(`${base}/v1/health`, { headers: { authorization: `Bearer ${token}`, origin: 'https://evil.example' } })
    expect(fromBrowser.status, 'a web page cannot call the API').toBe(403)
    const chat = await fetch(`${base}/v1/chat`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ message: 'oi Mika, tudo bem?' }),
    })
    expect(chat.status).toBe(200)
    const { reply } = (await chat.json()) as { reply: string }
    expect(reply.trim()).not.toBe('')

    await settings.getByLabel('Endereço (https)').fill(receiver.url)
    await settings.getByRole('button', { name: 'Adicionar webhook' }).click()
    const secret = (await settings.locator('code', { hasText: 'whsec_' }).textContent())?.trim() ?? ''
    expect(secret.startsWith('whsec_')).toBe(true)
    await panel.getByRole('button', { name: 'Testar', exact: true }).click()
    await expect.poll(() => receiver.deliveries.length, { timeout: 30_000 }).toBeGreaterThan(0)
    const ping = receiver.deliveries.find((d) => d.body.includes('"test"')) ?? receiver.deliveries[0]
    expect(signatureOk(secret, ping), 'the receiver can verify the signature').toBe(true)

    await panel.screenshot({ path: artifactPath('integrations-panel.png') })
    writeArtifact('integrations', { apiHealth: 200, wrongToken: 401, browserOrigin: 403, chatReplied: true, webhookSigned: true })
  } finally {
    receiver.close()
  }
})

const THEME = {
  name: 'Tema do arquivo',
  appearance: 'dark',
  colors: {
    background: '#101418', surface: '#161c22', raise: '#1d252d', sunken: '#0b0e11', border: '#2a333c',
    borderStrong: '#3a4550', text: '#e6edf3', textMuted: '#a5b1bd', textSubtle: '#7d8995', accent: '#f0a35e',
    accentText: '#f0a35e', onAccent: '#101418',
  },
}

test('tema por arquivo: um JSON na pasta de temas aparece e pode ser aplicado', async ({ app, profile }) => {
  test.setTimeout(240_000)
  mkdirSync(join(profile.userDataDir, 'themes'), { recursive: true })
  writeFileSync(join(profile.userDataDir, 'themes', 'tema-do-arquivo.json'), JSON.stringify(THEME))
  writeFileSync(join(profile.userDataDir, 'themes', 'quebrado.json'), '{"name": "sem cores", "appearance": "dark"}')
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  const settingsPromise = page.context().waitForEvent('page')
  await clickDockButton(page, 'Configurações')
  const settings = await settingsPromise
  await settings.getByRole('navigation', { name: 'Navegação de configurações' }).getByRole('button', { name: 'Mika' }).click()
  const section = settings.getByTestId('user-themes')
  await section.scrollIntoViewIfNeeded()
  await expect(section).toContainText('Tema do arquivo', { timeout: 30_000 })
  await expect(section, 'a broken file says why').toContainText('missing color')
  await section.getByRole('button', { name: /Tema do arquivo/ }).first().click()
  await expect.poll(() => settings.evaluate(() => document.documentElement.dataset.mikaTheme)).toBe('user:tema-do-arquivo')
  await expect
    .poll(() => settings.evaluate(() => document.documentElement.style.getPropertyValue('--bg')))
    .toBe('#101418')
  await section.screenshot({ path: artifactPath('user-theme-file.png') })
  writeArtifact('user-theme-file', { listed: 'Tema do arquivo', applied: 'user:tema-do-arquivo', brokenExplained: true })
})

test('/tela abre o recorte com tarja e a Mika responde sobre o pedaço escolhido', async ({ app, llm }) => {
  test.setTimeout(240_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  await page.evaluate(() => (window as unknown as Bridge).electronAPI.runtime.saveSetting('vision.enabled', true))
  const composer = await openComposer(page)
  await composer.fill('/tela')
  await page.getByRole('button', { name: 'Enviar mensagem' }).click()
  const dialog = page.getByTestId('screen-ask-dialog')
  await expect(dialog.getByRole('img', { name: /tela/i })).toBeVisible({ timeout: 60_000 })

  const canvas = dialog.getByTestId('screen-ask-canvas')
  const box = await canvas.boundingBox()
  if (!box) throw new Error('canvas sem caixa')
  await page.mouse.move(box.x + box.width * 0.1, box.y + box.height * 0.1)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.8, box.y + box.height * 0.8, { steps: 4 })
  await page.mouse.up()
  await dialog.getByRole('button', { name: 'Tarjar' }).click()
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.3, { steps: 4 })
  await page.mouse.up()
  await dialog.screenshot({ path: artifactPath('screen-ask-crop.png') })

  const before = llm.requests.length
  await dialog.getByRole('textbox', { name: 'O que você quer saber sobre isso?' }).fill('o que é esse botão?')
  await dialog.getByRole('button', { name: 'Perguntar' }).click()
  const answer = dialog.getByTestId('screen-ask-answer')
  await expect(answer).not.toBeEmpty({ timeout: 90_000 })
  const sent = JSON.stringify(llm.requests.slice(before).map((r) => r.body))
  expect(sent, 'the crop goes to the vision model as an image').toContain('images')
  await dialog.screenshot({ path: artifactPath('screen-ask-answer.png') })
  writeArtifact('screen-ask', { cropped: true, redactions: 1, answered: true })
})
