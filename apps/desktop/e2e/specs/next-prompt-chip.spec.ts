import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { openComposer } from '../fixtures/composer'
import { clickDockButton } from '../fixtures/dock'
import { snapTop } from '../fixtures/settled'
import { expect, test } from '../fixtures/tauri-app'

const SUGGESTION = 'E no modo difícil?'
let phase: 'before' | 'after' = 'after'
if (process.env.EVIDENCE_PHASE === 'before') phase = 'before'

type Runtime = {
  saveSetting(path: string, value: unknown): Promise<unknown>
  sendChatMessage(text: string): Promise<unknown>
  getChatHistory(): Promise<{ messages: { role: string; content: string }[] }>
}

test('next prompt becomes a one-click chip', async ({ app, llm }) => {
  test.setTimeout(240_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  await page.evaluate(async () => {
    const api = (window as unknown as { electronAPI: { runtime: Runtime } }).electronAPI.runtime
    await Promise.all([api.saveSetting('voice.sttEnabled', false), api.saveSetting('llm.suggestNextPrompt', true)])
  })
  llm.setReply(SUGGESTION)
  await page.evaluate(() => (window as unknown as { electronAPI: { runtime: Runtime } }).electronAPI.runtime.sendChatMessage('HOMOLOGA_NEXT_PROMPT: vamos jogar?'))

  const textarea = await openComposer(page)

  if (phase === 'before') {
    // Baseline main: sugestão existe só como placeholder fantasma, sem alvo de clique.
    await expect(textarea).toHaveAttribute('placeholder', new RegExp(SUGGESTION), { timeout: 30_000 })
    await expect(page.getByTestId('next-prompt-chip')).toHaveCount(0)
    await snapTop(page, artifactPath('next-prompt-chip-before.png'))
    writeArtifact('next-prompt-chip', { phase, ghostPlaceholder: true, clickableChip: false })
    return
  }

  // Branch feat/chat/next-prompt-chip: chip visível com a mesma sugestão do backend.
  const chip = page.getByTestId('next-prompt-chip')
  await expect(chip).toContainText(SUGGESTION, { timeout: 30_000 })
  await expect(chip.getByRole('button', { name: 'Perguntar' })).toBeVisible()
  await snapTop(page, artifactPath('next-prompt-chip-after.png'))

  await chip.getByRole('button', { name: 'Perguntar' }).click()
  await expect(chip).toHaveCount(0)
  await expect
    .poll(async () => {
      const history = await page.evaluate(() =>
        (window as unknown as { electronAPI: { runtime: Runtime } }).electronAPI.runtime.getChatHistory(),
      )
      return history.messages.filter((message) => message.role === 'user').at(-1)?.content
    })
    .toBe(SUGGESTION)
  await clickDockButton(page, 'Histórico (Ctrl+Shift+H)')
  const history = page.locator('[role="dialog"][aria-labelledby="chat-history-title"]')
  await expect(history).toBeVisible()
  await expect(history.getByText(SUGGESTION).last()).toBeVisible()
  await snapTop(page, artifactPath('next-prompt-chip-sent.png'))
  writeArtifact('next-prompt-chip', {
    phase,
    ghostPlaceholder: false,
    clickableChip: true,
    sentByChip: true,
    inHistory: true,
  })
})
