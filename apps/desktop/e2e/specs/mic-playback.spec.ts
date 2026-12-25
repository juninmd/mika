import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { openSettings, openTab } from '../fixtures/settings-tab'
import { expect, test } from '../fixtures/tauri-app'

// Chromium's fake mic beeps, so the clip is real audio: record it, end early, and it must play back.
test('grava o microfone e toca o que ele ouviu', async ({ app }) => {
  const { settings } = await openSettings(app)
  await openTab(settings, 'Dispositivos de Áudio')
  await settings.evaluate(() => {
    const clips = new Map<string, number>()
    const played: { size: number }[] = []
    Object.assign(window, { played })
    const { createObjectURL } = URL
    URL.createObjectURL = (blob: Blob) => {
      const url = createObjectURL.call(URL, blob)
      clips.set(url, blob.size)
      return url
    }
    const { play } = HTMLMediaElement.prototype
    HTMLMediaElement.prototype.play = function () {
      const size = clips.get(this.src)
      if (size !== undefined) played.push({ size })
      return play.call(this)
    }
  })
  const record = settings.getByRole('button', { name: 'Gravar e ouvir' })
  await record.scrollIntoViewIfNeeded()
  await settings.screenshot({ path: artifactPath('mic-playback-idle.png') })
  await record.click()
  const listen = settings.getByRole('button', { name: /^Gravando/ })
  await expect(listen).toBeVisible()
  await settings.waitForTimeout(1_500)
  await settings.screenshot({ path: artifactPath('mic-playback-recording.png') })
  await listen.click()
  await expect(record).toBeVisible({ timeout: 20_000 })
  await expect(settings.getByRole('alert')).toHaveCount(0)
  const played = await settings.evaluate(() => (window as unknown as { played: { size: number }[] }).played)
  expect(played).toHaveLength(1)
  expect(played[0].size).toBeGreaterThan(500)
  writeArtifact('mic-playback', { clips: played.length })
})
