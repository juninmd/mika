import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { clickDockButton } from '../fixtures/dock'
import { expect, test } from '../fixtures/tauri-app'
import { writeBeatLoop } from '../fixtures/voice/synth-beat'

type ShellWindow = { electronAPI: import('../../src/shared/electron-api-types').ElectronShellApi }

const FAKE_AGENT = join(__dirname, '..', 'fixtures', 'fake-acp-agent.mjs')
// Optional: frames for a GIF of the motion, written only when asked for (PR material, not an assertion).
const FRAMES_DIR = process.env.MIKA_E2E_FRAMES_DIR

const life = (page: Page) => page.evaluate(() => window.__mikaVrm!.readLife())

async function waitForVrm(page: Page): Promise<void> {
  await expect.poll(() => page.evaluate(() => Boolean(window.__mikaVrm)), { timeout: 60_000 }).toBe(true)
  await expect.poll(async () => (await life(page)).geometries, { timeout: 60_000 }).toBeGreaterThan(0)
}

/** Avatar screenshots while `until` is false: GIF frames when `MIKA_E2E_FRAMES_DIR` is set. */
async function recordFrames(page: Page, name: string, ms: number): Promise<void> {
  if (!FRAMES_DIR) return
  const dir = join(FRAMES_DIR, name)
  mkdirSync(dir, { recursive: true })
  for (let i = 0, end = Date.now() + ms; Date.now() < end; i++) {
    await page.screenshot({ path: join(dir, `${String(i).padStart(4, '0')}.png`) })
  }
}

test.describe('ideias do Puppet no avatar', () => {
  test('o rosto acompanha o agente ACP: pensando, rodando ferramenta, falha e pronto', async ({ app }) => {
    test.setTimeout(120_000)
    const page = await app.firstWindow()
    await waitForVrm(page)

    const seen: string[] = []
    const watch = (async () => {
      for (const end = Date.now() + 30_000; Date.now() < end && seen.at(-1) !== 'happy'; ) {
        const { expression } = await life(page)
        if (seen.at(-1) !== expression) seen.push(expression)
        await page.waitForTimeout(100)
      }
    })()
    const cwd = test.info().outputDir
    mkdirSync(cwd, { recursive: true })
    const prompt = page.evaluate(async ({ script, cwd }) => {
      const runtime = (window as unknown as ShellWindow).electronAPI.runtime
      await runtime.integrations({
        action: 'save-agents',
        agents: [{ id: 'fake', name: 'Fake ACP', command: 'node', args: [script] }],
      })
      const session = await runtime.createAcpSession({ agentId: 'fake', cwd })
      return runtime.promptAcpSession({ sessionId: session.id, text: 'rode os testes' })
    }, { script: FAKE_AGENT, cwd })
    const frames = recordFrames(page, 'acp', 7_000)
    await Promise.all([prompt, watch, frames])

    for (const step of ['thinking', 'determined', 'confused', 'happy']) expect(seen).toContain(step)
    expect(seen.indexOf('thinking')).toBeLessThan(seen.indexOf('confused'))
    expect(seen.indexOf('confused')).toBeLessThan(seen.lastIndexOf('happy'))
    await page.screenshot({ path: artifactPath('puppet-ideas-acp-done.png') })
    writeArtifact('puppet-ideas-acp', { expressions: seen })
  })

  test('passar o mouse na cabeça faz carinho; uma passada rápida não', async ({ app }) => {
    const page = await app.firstWindow()
    await waitForVrm(page)
    const canvas = page.locator('canvas.live2d-container')
    const box = await canvas.boundingBox()
    if (!box) throw new Error('canvas do avatar sem caixa')
    const head = { x: box.x + box.width * 0.5, y: box.y + box.height * 0.14 }

    // A quick pass over the head (well under the 1.2 s stroke) leaves her face alone.
    for (let i = 0; i < 6; i++) await page.mouse.move(head.x + (i % 2 ? 30 : -30), head.y, { steps: 2 })
    expect((await life(page)).expression).toBe('neutral')

    const frames = recordFrames(page, 'headpat', 3_500)
    for (let i = 0, end = Date.now() + 2_000; Date.now() < end; i++) {
      await page.mouse.move(head.x + (i % 2 ? 40 : -40), head.y + (i % 3) * 4, { steps: 4 })
    }
    await expect.poll(async () => (await life(page)).expression, { timeout: 5_000 }).not.toBe('neutral')
    const reacted = (await life(page)).expression
    await frames
    await page.screenshot({ path: artifactPath('puppet-ideas-headpat.png') })
    writeArtifact('puppet-ideas-headpat', { expressionAfterStroke: reacted })
  })

})

test.describe('ideias do Puppet: música no microfone', () => {
  // The fake mic reads its file when the browser starts, so the loop must exist before the app does.
  test.beforeEach(() => {
    mkdirSync(test.info().outputDir, { recursive: true })
    const wav = join(test.info().outputDir, 'beat-loop.wav')
    writeBeatLoop(wav)
    process.env.MIKA_E2E_FAKE_AUDIO = wav
  })
  test.afterEach(() => {
    delete process.env.MIKA_E2E_FAKE_AUDIO
  })

  test('ouvindo música no microfone ela balança na batida, e a opção da aba Skin desliga', async ({ app }) => {
    test.setTimeout(240_000)
    const page = await app.firstWindow()
    await waitForVrm(page)
    await page.evaluate(async () => {
      const runtime = (window as unknown as ShellWindow).electronAPI.runtime
      await runtime.saveSetting('voice.vadSilenceMs', 600)
      await runtime.saveSetting('voice.sttEnabled', true)
      await runtime.saveSetting('voice.inputMode', 'continuous')
    })

    await expect.poll(async () => (await life(page)).beat, { timeout: 120_000, intervals: [50] }).toBeGreaterThan(0.2)
    const pitches: number[] = []
    for (let end = Date.now() + 4_000; Date.now() < end; ) {
      pitches.push((await life(page)).headPitch)
      await page.waitForTimeout(40)
    }
    const nod = Math.max(...pitches) - Math.min(...pitches)
    await recordFrames(page, 'beat', 6_000)
    await page.screenshot({ path: artifactPath('puppet-ideas-beat.png') })

    const settingsPromise = page.context().waitForEvent('page')
    await clickDockButton(page, 'Configurações')
    const settings = await settingsPromise
    await settings.waitForLoadState('domcontentloaded')
    await settings.getByRole('navigation').getByRole('button', { name: 'Mika', exact: true }).click()
    await settings.locator('button').filter({ hasText: 'Skin' }).first().click()
    const toggle = settings.getByRole('switch', { name: 'Dançar com a música', exact: true })
    await expect(toggle).toHaveAttribute('aria-checked', 'true', { timeout: 60_000 })
    await toggle.scrollIntoViewIfNeeded()
    await settings.screenshot({ path: artifactPath('puppet-ideas-skin-music.png') })
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-checked', 'false')

    const off: number[] = []
    for (let end = Date.now() + 3_000; Date.now() < end; ) {
      off.push((await life(page)).beat)
      await page.waitForTimeout(50)
    }
    expect(Math.max(...off)).toBe(0)
    writeArtifact('puppet-ideas-beat', { headPitchRange: nod, beatAfterToggleOff: Math.max(...off) })
    await settings.close()
  })
})
