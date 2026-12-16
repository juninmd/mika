import type { Page } from '@playwright/test'
import type { ElectronShellApi } from '../../src/shared/electron-api-types'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { callE2eHook, expect, test } from '../fixtures/tauri-app'

type Bridge = Window & { electronAPI: ElectronShellApi }

// Quem a Mika vê na tela entra no catálogo COM o rosto que o modelo de visão marcou: o card mostra o
// recorte, não o ícone do tipo. Estímulo: `vision-ingest` (o tick REAL do watcher, sem captura) com a
// "tela" que o modelo viu; a caixa do rosto vem no bloco `GAME_SIGNAL`, como o prompt pede.

const NAME = 'Capitã Aurora'

/** Uma "tela" 1280x720 desenhada no próprio webview: fundo de jogo e um rosto em desenho em 640,300. */
async function screenWithFace(page: Page): Promise<string> {
  return page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 1280
    canvas.height = 720
    const ctx = canvas.getContext('2d') as CanvasRenderingContext2D
    ctx.fillStyle = '#1d2b3a'
    ctx.fillRect(0, 0, 1280, 720)
    ctx.fillStyle = '#e6b88a'
    ctx.beginPath()
    ctx.ellipse(640, 300, 90, 115, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#5b2c1a'
    ctx.fillRect(550, 185, 180, 55)
    ctx.fillStyle = '#20232a'
    for (const x of [605, 675]) {
      ctx.beginPath()
      ctx.arc(x, 290, 12, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.strokeStyle = '#a0413c'
    ctx.lineWidth = 6
    ctx.beginPath()
    ctx.arc(640, 345, 32, 0.15 * Math.PI, 0.85 * Math.PI)
    ctx.stroke()
    return canvas.toDataURL('image/jpeg', 0.9)
  })
}

function rawAnalysis(): string {
  // Caixa em 0..1000 da imagem: x 550..730 de 1280 e y 185..415 de 720.
  const face = { image: 0, box: [430, 257, 570, 576] }
  const signal = {
    isLikelyGame: true,
    game: 'Aurora Quest',
    gameMoment: null,
    tense: false,
    people: [{ name: NAME, type: 'fictional_character', confidence: 'high', face }],
  }
  return `A capitã aparece na tela de diálogo.\nGAME_SIGNAL: ${JSON.stringify(signal)}`
}

test('quem a Mika vê na tela entra no catálogo com o rosto recortado como foto', async ({ app }) => {
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  await expect
    .poll(() => page.evaluate(async () => (await (window as unknown as Bridge).electronAPI.runtime.getHealth()).bootstrap.pluginsReady))
    .toBe(true)

  await callE2eHook(page, 'vision-ingest', { raw: rawAnalysis(), images: [await screenWithFace(page)] })

  const opened = app.waitForEvent('window')
  await page.evaluate(() => (window as unknown as Bridge).electronAPI.shell.openSettings())
  const settings = await opened
  await settings.waitForLoadState('domcontentloaded')
  await settings.getByLabel('Abrir paleta de comandos').click()
  await settings.getByLabel('Buscar configurações').fill('person-catalog')
  await settings.keyboard.press('Enter')

  const photo = settings.getByRole('img', { name: NAME })
  await expect(photo).toBeVisible({ timeout: 15_000 })
  const src = await photo.getAttribute('src')
  expect(src, 'a foto é o recorte local, servido como data URL').toMatch(/^data:image\/jpeg;base64,/)
  const size = await photo.evaluate((img: HTMLImageElement) => ({ width: img.naturalWidth, height: img.naturalHeight }))
  expect(size.width / size.height, 'recorte 4:3, a proporção do card').toBeCloseTo(4 / 3, 1)

  await photo.scrollIntoViewIfNeeded()
  writeArtifact('person-catalog-faces', { name: NAME, photo: 'data:image/jpeg', ...size })
  await settings.screenshot({ path: artifactPath('person-catalog-faces.png') })
})
