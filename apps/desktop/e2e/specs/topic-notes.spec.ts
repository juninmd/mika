import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import type { ElectronShellApi } from '../../src/shared/electron-api-types'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import type { FakeOllama } from '../fixtures/fake-ollama-server'
import { outgoingSystem } from '../fixtures/outgoing-prompt'
import { snapTop, waitForUiIdle } from '../fixtures/settled'
import { openSettings, openTab, save } from '../fixtures/settings-tab'
import { expect, test } from '../fixtures/tauri-app'

// Fichas por assunto: the proof is what leaves by HTTP to the model. A note is there when its topic is in
// the message and is not there when it is not, and an imported character brings its own notes with the names
// already in place of {{user}} and {{char}}.

type Bridge = Window & { electronAPI: ElectronShellApi }

const SECRET_DETAIL = 'joga de sangramento e travou na Malenia'

async function promptFor(page: Page, llm: FakeOllama, text: string): Promise<string> {
  const from = llm.requests.length
  await page.evaluate((message) => (window as unknown as Bridge).electronAPI.runtime.sendChatMessage(message), text)
  return outgoingSystem(llm, text, from)
}

test('ficha criada na tela só entra no prompt quando o assunto aparece', async ({ app, llm }) => {
  const { page, settings } = await openSettings(app)
  await openTab(settings, 'Fichas')
  const form = settings.getByTestId('topic-note-form')
  await expect(form).toBeVisible()
  await snapTop(settings, artifactPath('topic-notes-empty.png'))

  // Without a keyword the note would never show up: the screen says so and keeps what was typed.
  await form.getByLabel('Assunto').fill('Elden Ring')
  await form.getByLabel('O que ela deve lembrar').fill(SECRET_DETAIL)
  await form.getByRole('button', { name: 'Criar ficha' }).click()
  await expect(form.getByRole('alert')).toContainText('ao menos uma palavra-chave')
  await expect(form.getByLabel('Assunto')).toHaveValue('Elden Ring')

  await form.getByLabel('Palavras-chave').fill('Elden Ring, Malênia')
  await form.getByRole('button', { name: 'Criar ficha' }).click()
  const row = settings.getByTestId('topic-note-row')
  await expect(row).toContainText('Elden Ring')

  const tester = settings.getByTestId('topic-note-tester')
  await tester.getByLabel('O que você diria para ela').fill('que horas são?')
  await expect(tester).toContainText('Nenhuma ficha entraria.')
  await tester.getByLabel('O que você diria para ela').fill('nao passo da MALENIA')
  await expect(tester).toContainText('Ela lembraria de:')
  await waitForUiIdle(settings)
  await settings.getByTestId('topic-note-list').screenshot({ path: artifactPath('topic-notes-list.png') })
  await snapTop(settings, artifactPath('topic-notes-screen.png'))

  const offTopic = await promptFor(page, llm, 'como faz um bolo de cenoura?')
  expect(offTopic).not.toContain(SECRET_DETAIL)
  const onTopic = await promptFor(page, llm, 'hoje eu volto na malenia')
  expect(onTopic).toContain('## Notes On This Topic')
  expect(onTopic).toContain(SECRET_DETAIL)
  // The subject outlives the one message that named it.
  const followUp = await promptFor(page, llm, 'e aí, alguma dica?')
  expect(followUp).toContain(SECRET_DETAIL)

  const toggle = row.getByRole('switch', { name: 'Usar ficha: Elden Ring' })
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-checked', 'false')
  expect(await promptFor(page, llm, 'malenia de novo')).not.toContain(SECRET_DETAIL)

  await row.getByRole('button', { name: 'Apagar: Elden Ring' }).click()
  await row.getByRole('button', { name: /^Confirmar/ }).click()
  await expect(settings.getByTestId('topic-note-row')).toHaveCount(0)

  writeArtifact('topic-notes', { offTopic: false, onTopic: true, followUp: true, switchedOff: false, deleted: true })
})

const CARD = {
  spec: 'chara_card_v2',
  spec_version: '2.0',
  data: {
    name: 'Lyra',
    description: '{{char}} é uma caçadora de relíquias. {{user}} é o parceiro dela.',
    personality: 'Sarcástica e leal.',
    scenario: 'Um porto em ruínas.',
    first_mes: '*{{char}} acena.* Demorou, {{user}}!',
    alternate_greetings: ['Shh, {{user}}. Tem gente vindo.'],
    mes_example: '<START>\n{{user}}: tudo bem?\n{{char}}: Já estive pior.',
    system_prompt: 'Fale como {{char}}.',
    post_history_instructions: '{{char}} nunca revela o mapa sem {{user}} pedir.',
    creator_notes: 'Combina com aventura.',
    tags: ['aventura', 'fantasia'],
    character_book: {
      entries: [
        { keys: ['Farol'], content: 'O farol esconde a relíquia que {{char}} procura com {{user}}.', enabled: true, name: 'Farol de Ossos' },
        { keys: ['Irmandade'], content: 'A Irmandade persegue {{char}}.', enabled: true },
      ],
    },
  },
}

/** Rust opens the system's own file dialog, out of reach of Playwright: the path is typed with real keys. */
async function pickInNativeDialog(path: string) {
  let dialog = ''
  await expect
    .poll(() => {
      try {
        dialog = execFileSync('xdotool', ['search', '--onlyvisible', '--name', '^(Open File|Abrir arquivo|Open|Abrir)'], { encoding: 'utf8' })
          .trim()
          .split('\n')
          .at(-1) ?? ''
      } catch {
        dialog = ''
      }
      return dialog
    }, { timeout: 15_000 })
    .not.toBe('')
  execFileSync('xdotool', ['windowfocus', '--sync', dialog])
  execFileSync('xdotool', ['type', '--delay', '30', path])
  execFileSync('xdotool', ['key', 'Return'])
}

test('card importado troca os nomes e traz as fichas dele', async ({ app, llm }) => {
  test.skip(process.platform !== 'linux', 'o seletor nativo é dirigido com xdotool')
  const cardPath = join(mkdtempSync(join(tmpdir(), 'mika-card-')), 'lyra.json')
  writeFileSync(cardPath, JSON.stringify(CARD))

  const { page, settings } = await openSettings(app, (main) => save(main, 'user.name', 'Antonio'))
  await openTab(settings, 'Personagem')
  const card = settings.getByTestId('character-card-import')
  await card.scrollIntoViewIfNeeded()
  await card.getByRole('button', { name: 'Escolher card…' }).click()
  await pickInNativeDialog(cardPath)

  const preview = settings.getByTestId('card-preview')
  await expect(preview).toContainText('Lyra é uma caçadora de relíquias. Antonio é o parceiro dela.')
  await expect(preview).toContainText('Farol de Ossos')
  await expect(preview).not.toContainText('{{')
  await preview.scrollIntoViewIfNeeded()
  await waitForUiIdle(settings)
  await card.screenshot({ path: artifactPath('character-card-preview.png') })
  await card.getByRole('button', { name: 'Aplicar ao personagem' }).click()
  await expect(preview).toHaveCount(0)

  await openTab(settings, 'Fichas')
  await expect(settings.getByTestId('topic-note-row')).toHaveCount(2)
  await expect(settings.getByTestId('topic-note-list')).toContainText('Só com Lyra')
  await snapTop(settings, artifactPath('topic-notes-imported.png'))
  await settings.getByTestId('topic-note-list').screenshot({ path: artifactPath('topic-notes-imported-list.png') })

  const quiet = await promptFor(page, llm, 'bom dia')
  expect(quiet).toContain('Lyra é uma caçadora de relíquias. Antonio é o parceiro dela.')
  expect(quiet).toContain('Lyra nunca revela o mapa sem Antonio pedir.')
  expect(quiet).not.toContain('esconde a relíquia')
  expect(quiet).not.toMatch(/\{\{(user|char)\}\}/)
  const onTopic = await promptFor(page, llm, 'vamos até o farol?')
  expect(onTopic).toContain('O farol esconde a relíquia que Lyra procura com Antonio.')
  expect(onTopic).not.toContain('Irmandade persegue')

  // Another character: Lyra's notes sleep.
  await save(page, 'character.name', 'Mika')
  expect(await promptFor(page, llm, 'e o farol?')).not.toContain('esconde a relíquia')

  writeArtifact('character-card-import-notes', { namesFilled: true, notes: 2, onlyOnTopic: true, asleepForOthers: true })
})
