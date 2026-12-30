import { cpSync, existsSync, readdirSync } from 'node:fs'
import { basename, join } from 'node:path'
import type { Page } from '@playwright/test'
import { DEFAULT_MODEL_PATH } from '../../src/shared/avatar-model'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { sendChat } from '../fixtures/code-agent'
import { expect, test as base } from '../fixtures/tauri-app'

type RuntimeApi = { electronAPI: { runtime: { saveSetting: (path: string, value: unknown) => unknown } } }

// No Live2D model ships with the repository (LICENSE-ASSETS.md): point this at one model folder, the one
// that holds `<name>.model3.json`, exactly what "Importar modelo" would copy into the profile.
const MODEL_DIR = process.env.MIKA_E2E_LIVE2D_DIR ?? ''
const SETTINGS_FILE = existsSync(MODEL_DIR) ? readdirSync(MODEL_DIR).find((file) => file.endsWith('.model3.json')) : undefined
const SLUG = basename(MODEL_DIR)
const MODEL_PATH = `live2d/${SLUG}/${SETTINGS_FILE}`

const test = base.extend({
  profile: async ({ profile }, use) => {
    if (SETTINGS_FILE) cpSync(MODEL_DIR, join(profile.userDataDir, 'live2d', SLUG), { recursive: true })
    await use(profile)
  },
})
if (SETTINGS_FILE) test.use({ skin: MODEL_PATH })

const CANVAS = '.live2d-container canvas'
const HEAD = 'ParamAngleX'

async function waitForModel(page: Page): Promise<void> {
  await expect(page.locator(CANVAS)).toHaveCount(1, { timeout: 60_000 })
  await expect
    .poll(() => page.evaluate((id) => Number.isFinite(window.__mikaLive2D?.readParams([id])[id]), HEAD), { timeout: 60_000 })
    .toBe(true)
  // The avatar fades and slides in; a photo taken midway differs from the next one by itself.
  await page.locator('.live2d-container.avatar-enter').evaluate((container) =>
    Promise.all(container.getAnimations().map((animation) => animation.finished)),
  )
}

/** Holds one pose: raw parameters over everything else, ticker stopped, one frame painted. Returns the head only. */
async function photograph(page: Page, params: Record<string, number>, name: string): Promise<string> {
  await page.evaluate(async (overrides) => {
    window.__mikaLive2D?.probe(overrides)
    await window.__mikaLive2D?.freeze(null, 0.2)
  }, params)
  await page.screenshot({ path: artifactPath(`live2d-${SLUG}-${name}.png`) })
  const box = await page.locator(CANVAS).boundingBox()
  if (!box) throw new Error('canvas sem área')
  // The layout stands every model centered and full height: this is its head, clear of the dock and the mic chip.
  const clip = { x: box.x + box.width * 0.36, y: box.y + box.height * 0.07, width: box.width * 0.28, height: box.height * 0.18 }
  return (await page.screenshot({ clip })).toString('base64')
}

/** Share of pixels that changed visibly between two screenshots of the same size. */
const changedShare = (page: Page, a: string, b: string): Promise<number> =>
  page.evaluate(async (shots) => {
    const [first, second] = await Promise.all(
      shots.map(async (shot) => {
        const image = new Image()
        image.src = `data:image/png;base64,${shot}`
        await image.decode()
        const canvas = document.createElement('canvas')
        canvas.width = image.width
        canvas.height = image.height
        const context = canvas.getContext('2d')
        if (!context) throw new Error('no 2d context')
        context.drawImage(image, 0, 0)
        return context.getImageData(0, 0, image.width, image.height).data
      }),
    )
    let changed = 0
    for (let i = 0; i < first.length; i += 4) {
      if (Math.abs(first[i] - second[i]) + Math.abs(first[i + 1] - second[i + 1]) + Math.abs(first[i + 2] - second[i + 2]) > 60) changed++
    }
    return changed / (first.length / 4)
  }, [a, b])

test.describe('avatar Live2D importado', () => {
  test.skip(!SETTINGS_FILE, 'MIKA_E2E_LIVE2D_DIR não aponta para a pasta de um modelo .model3.json')

  test('desenha sob a CSP de produção, obedece aos parâmetros e volta depois de trocar de skin', async ({ app }) => {
    test.setTimeout(300_000)
    const page = await app.firstWindow()
    const errors: string[] = []
    page.on('console', (message) => {
      if (message.type() === 'error' && /live2d|pixi|webgl|shader|unsafe-eval|content security/i.test(message.text())) {
        errors.push(message.text())
      }
    })
    await page.reload()
    await waitForModel(page)

    const left = await photograph(page, { [HEAD]: -30 }, 'olha-esquerda')
    const leftAgain = await photograph(page, { [HEAD]: -30 }, 'olha-esquerda')
    const right = await photograph(page, { [HEAD]: 30 }, 'olha-direita')
    const noise = await changedShare(page, left, leftAgain)
    const turned = await changedShare(page, left, right)
    // Names that never reach the mesh leave only the noise: the head stays put and nothing throws.
    expect(turned, 'virar a cabeça não mudou o desenho').toBeGreaterThan(Math.max(0.05, noise * 2))

    await photograph(page, { [HEAD]: 0, ParamMouthOpenY: 0, ParamA: 0 }, 'boca-fechada')
    await photograph(page, { [HEAD]: 0, ParamMouthOpenY: 1, ParamA: 1 }, 'boca-aberta')
    await page.evaluate(() => window.__mikaLive2D?.resume())

    const setSkin = (modelPath: string) =>
      page.evaluate(
        (path) => (window as unknown as RuntimeApi).electronAPI.runtime.saveSetting('character.modelPath', path),
        modelPath,
      )
    await setSkin(DEFAULT_MODEL_PATH)
    await expect(page.locator(CANVAS)).toHaveCount(0, { timeout: 60_000 })
    await setSkin(MODEL_PATH)
    await waitForModel(page)
    const back = await photograph(page, { [HEAD]: -30 }, 'depois-da-troca')
    const afterSwap = await changedShare(page, left, back)
    expect(afterSwap, 'o modelo voltou diferente depois da troca de skin').toBeLessThan(turned)

    expect(errors).toEqual([])
    writeArtifact(`live2d-${SLUG}`, { model: MODEL_PATH, noise, turned, afterSwap, errors })
  })

  test('sai numa selfie que ela manda na conversa', async ({ app, llm }) => {
    test.setTimeout(240_000)
    const page = await app.firstWindow()
    await waitForModel(page)
    const asked = 'HOMOLOGA_SELFIE_LIVE2D: manda uma foto sua'
    llm.scriptTurn(asked, [{ call: { name: 'selfie', args: { scene: 'cafe' } } }, { reply: 'Olha eu aqui!' }])
    await sendChat(page, asked)
    const photo = page.getByTestId('selfie-photo')
    await photo.locator('img').waitFor({ timeout: 90_000 })
    await photo.click()
    const open = page.getByTestId('selfie-open')
    await expect(open).toBeVisible()
    await open.screenshot({ path: artifactPath(`live2d-${SLUG}-selfie.png`) })
    // The stage is as it was: the photo is taken at another size.
    const canvas = await page.locator(CANVAS).evaluate((element) => [(element as HTMLCanvasElement).width, element.clientWidth * devicePixelRatio])
    expect(Math.abs(canvas[0] - canvas[1])).toBeLessThanOrEqual(2)
  })
})
