import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { openSettings, openTab, save } from '../fixtures/settings-tab'
import { expect, test } from '../fixtures/tauri-app'

// Rotinas counted reminders and Personagem always answered ok: each must test what its tab shows.
test('Rotinas e Personagem testam o que a própria aba mostra', async ({ app }) => {
  const { page, settings } = await openSettings(app, (main) => save(main, 'character.name', 'Zefirina'))
  const messages: string[] = []
  const check = async (button: RegExp, message: RegExp, shot: string) => {
    await settings.getByRole('button', { name: button }).click()
    const answer = settings.getByText(message)
    await expect(answer).toBeVisible({ timeout: 30_000 })
    messages.push(await answer.innerText())
    await settings.screenshot({ path: artifactPath(shot) })
  }

  await openTab(settings, 'Rotinas')
  await check(/^Testar .*Rotinas/, /rotinas lido: 0 rotina/, 'test-routines-ok.png')
  await save(page, 'scheduler.enabled', false)
  await check(/^Testar .*Rotinas/, /Agenda desligada/, 'test-routines-off.png')

  await openTab(settings, 'Personagem')
  await check(/^Testar .*Personagem/, /Zefirina está pronta para conversar/, 'test-character.png')
  writeArtifact('settings-test-agenda-character', { messages })
})
