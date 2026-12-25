import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, type Page } from '@playwright/test'
import { enUS } from '../../../../packages/sdk/src/i18n/locales/en-US'
import { ptBR } from '../../../../packages/sdk/src/i18n/locales/pt-BR'
import { enUS as wizardEn } from '../../src/renderer/src/components/wizard/copy/en-us'
import { ptBR as wizardPt } from '../../src/renderer/src/components/wizard/copy/pt-br'
import { clickDockButton } from '../fixtures/dock'
import type { FakeOllama } from '../fixtures/fake-ollama-server'
import { waitForUiIdle } from '../fixtures/settled'
import { enableShellChrome } from '../fixtures/shell-chrome'
import { callE2eHook, type TauriShellApp, test } from '../fixtures/tauri-app'

/**
 * Every app screenshot the READMEs show, taken from the real app (e2e binary, test LLM, throwaway
 * profile): `docs/screenshots/readme` in English and `docs/screenshots/readme-pt-BR` in Portuguese.
 * `pnpm readme:shots` after `pnpm --filter @mika/desktop build:e2e`; add `--grep pt-BR` for one language.
 */
type Api = {
  saveSetting: (path: string, value: unknown) => Promise<unknown>
  executeTool: (name: string, args: Record<string, unknown>) => Promise<unknown>
  sendChatMessage: (text: string) => Promise<unknown>
}
type Bridge = {
  electronAPI: {
    runtime: Api
    shell: {
      window: { setMiniMode: (on: boolean) => Promise<unknown> }
      pluginViews: { open: (view: { pluginId: string; viewId: string }) => Promise<unknown> }
    }
  }
}

const save = (page: Page, path: string, value: unknown) =>
  page.evaluate(([p, v]) => (window as never as Bridge).electronAPI.runtime.saveSetting(p as string, v), [path, value])
const tool = (page: Page, name: string, args: Record<string, unknown>) =>
  page.evaluate(([n, a]) => (window as never as Bridge).electronAPI.runtime.executeTool(n as string, a as never), [name, args])

const LANGUAGES = [
  {
    locale: 'en-US',
    dir: 'readme',
    t: enUS,
    wizard: wizardEn,
    facts: ['likes filter coffee', 'plays Hades on weekends', 'works with Rust', 'is learning to play the guitar'],
    question: 'Which boss should I practice today?',
    reply: 'Go for the Mantis Lords. You were two hits away last night, and your dodge timing got a lot better.',
    places: [
      ['Dirtmouth', 'Quiet village above the caves', ['Forgotten Crossroads'], ['Map']],
      ['Forgotten Crossroads', 'First area below the well', ['Greenpath'], ['Vengeful Spirit']],
      ['Greenpath', 'Overgrown caves with acid pools', ['Forgotten Crossroads'], ['Mothwing Cloak']],
    ],
    routine: ['Drink water', 'Remind me to drink water with a joke.'],
    victory: 'Beat Hornet',
    death: 'Fell on the spikes',
    recap: 'You beat Hornet today. That was a good run!',
    welcome: 'Hi! Let us set things up, it is quick.',
  },
  {
    locale: 'pt-BR',
    dir: 'readme-pt-BR',
    t: ptBR,
    wizard: wizardPt,
    facts: ['gosta de café coado', 'joga Hades no fim de semana', 'trabalha com Rust', 'está aprendendo violão'],
    question: 'Qual chefe eu treino hoje?',
    reply: 'Vai de Lordes Louva-a-deus. Ontem faltaram dois golpes, e a sua esquiva melhorou muito.',
    places: [
      ['Dirtmouth', 'Vila calma em cima das cavernas', ['Encruzilhada Esquecida'], ['Mapa']],
      ['Encruzilhada Esquecida', 'Primeira área depois do poço', ['Caminho Verde'], ['Espírito Vingativo']],
      ['Caminho Verde', 'Cavernas tomadas por plantas e ácido', ['Encruzilhada Esquecida'], ['Manto de Mariposa']],
    ],
    routine: ['Beber água', 'Me lembra de beber água com uma piada.'],
    victory: 'Venceu a Hornet',
    death: 'Caiu nos espinhos',
    recap: 'Hoje você venceu a Hornet. Mandou bem!',
    welcome: 'Oi! Vamos ajeitar tudo, é rapidinho.',
  },
] as const
type Language = (typeof LANGUAGES)[number]

/** Settings tab id (`settings-tab-<id>`) by section of the rail, with the file each one is saved to. */
const SETTINGS_TABS = [
  ['mika', { character: '00-mika-personagem', skin: '00-mika-skin', mood: '00-mika-humor-e-afinidade', user: '00-mika-usuario' }],
  [
    'cognicao',
    {
      llm: '01-cognicao-nucleo-llm',
      embeddings: '01-cognicao-embeddings',
      brain: '01-cognicao-memoria',
      vision: '01-cognicao-visao',
      decision: '01-cognicao-decisao',
      prompts: '01-cognicao-prompts',
    },
  ],
  ['voz', { voice: '02-voz-fala-tts', stt: '02-voz-escuta-stt', 'audio-devices': '02-voz-dispositivos-de-audio' }],
  ['interacao', { 'gamer-companion': '03-interacao-gamer-companion', 'person-catalog': '03-interacao-catalogo-de-pessoas' }],
  [
    'ferramentas',
    {
      'tools-mcp': '04-ferramentas-catalogo',
      'computer-use': '04-ferramentas-controle-do-computador',
      browser: '04-ferramentas-navegador',
      scheduler: '04-ferramentas-lembretes',
      routines: '04-ferramentas-rotinas',
      permissions: '04-ferramentas-permissoes',
      mcp: '04-ferramentas-mcp',
      integrations: '04-ferramentas-integracoes',
    },
  ],
  ['conta', { credentials: '05-conta-credenciais', privacy: '05-conta-privacidade', backup: '05-conta-backup' }],
  [
    'sistema',
    {
      overview: '06-sistema-resumo',
      shortcuts: '06-sistema-atalhos',
      modules: '06-sistema-modulos',
      homologation: '06-sistema-diagnostico',
      logs: '06-sistema-logs',
      updates: '06-sistema-atualizacoes',
      about: '06-sistema-sobre-e-licencas',
    },
  ],
] as const satisfies ReadonlyArray<readonly [string, Record<string, string>]>

const SHELL_SIZE = { width: 400, height: 640 }
const SETTINGS_SIZE = { width: 1270, height: 760 }

/** Panels load in chunks and lists arrive over IPC: a shot taken before that shows grey skeletons. */
async function waitForContent(page: Page, file: string): Promise<void> {
  const pending = page.locator('[aria-busy="true"], .animate-spin').filter({ visible: true })
  await expect(pending, `${file} is still loading`).toHaveCount(0, { timeout: 120_000 })
}

/** Only the document and clipped boxes: a click on the rail can nudge them and cut the window's header. */
const undoNudge = (page: Page) =>
  page.evaluate(() => {
    window.scrollTo(0, 0)
    for (const el of document.querySelectorAll('*'))
      if (el.scrollTop && getComputedStyle(el).overflowY === 'hidden') el.scrollTop = 0
  })

async function shot(page: Page, lang: Language, file: string): Promise<void> {
  const [folder = ''] = file.split('/')
  const dir = join(__dirname, '../../../../docs/screenshots', lang.dir)
  mkdirSync(join(dir, folder), { recursive: true })
  await waitForContent(page, file)
  await undoNudge(page)
  await waitForUiIdle(page)
  await page.screenshot({ path: join(dir, `${file}.png`) })
}

async function start(app: TauriShellApp, lang: Language): Promise<Page> {
  const page = await app.firstWindow()
  await save(page, 'voice.sttEnabled', false)
  await save(page, 'app.locale', lang.locale)
  await expect.poll(() => page.evaluate(() => document.documentElement.lang)).toBe(lang.locale)
  await page.setViewportSize(SHELL_SIZE)
  return page
}

async function openSettings(app: TauriShellApp, page: Page, lang: Language): Promise<Page> {
  const opened = app.waitForEvent('window')
  await clickDockButton(page, lang.t['shell.dock.settings'])
  const settings = await opened
  await settings.setViewportSize(SETTINGS_SIZE)
  await expect(settings.getByRole('navigation', { name: lang.t['shell.settingsNav.ariaLabel'] })).toBeVisible()
  // The avatar would keep rendering behind: on a software GPU that makes each shot take 16 s.
  await page.goto('about:blank')
  return settings
}

async function openTab(settings: Page, lang: Language, section: string, tab: string): Promise<void> {
  const label = lang.t[`shell.settingsNav.section.${section}` as keyof typeof lang.t]
  await settings.getByRole('navigation', { name: lang.t['shell.settingsNav.ariaLabel'] }).getByRole('button', { name: label, exact: true }).click()
  const button = settings.locator(`[id="settings-tab-${tab}"]`)
  await button.click()
  await expect(button).toHaveAttribute('aria-selected', 'true')
  await waitForUiIdle(settings)
}

async function chatOnce(page: Page, llm: FakeOllama, lang: Language): Promise<void> {
  llm.setReply(lang.reply)
  await page.evaluate((text) => (window as never as Bridge).electronAPI.runtime.sendChatMessage(text), lang.question)
  await expect(page.getByText(lang.reply).first()).toBeVisible()
}

for (const lang of LANGUAGES) {
  test.describe(lang.locale, () => {
    test('shell', async ({ app, llm }) => {
      const page = await start(app, lang)
      await expect.poll(() => page.evaluate(() => Boolean(window.__mikaVrm)), { timeout: 60_000 }).toBe(true)
      await enableShellChrome(page)
      await page.waitForTimeout(4_000) // the avatar's entrance walk
      await shot(page, lang, 'shell/avatar')

      await chatOnce(page, llm, lang)
      await clickDockButton(page, `${lang.t['shell.dock.chat']} (Ctrl+Space)`)
      const composer = page.locator('textarea[name="prompt"]')
      await expect(composer).toBeVisible()
      await shot(page, lang, 'shell/chat')
      await composer.fill('/')
      await shot(page, lang, 'shell/chat-comandos')
      await composer.fill('')
      await page.keyboard.press('Escape')

      await page.keyboard.press('Control+k')
      await expect(page.getByLabel(lang.t['shell.palette.searchLabel'])).toBeVisible()
      await shot(page, lang, 'shell/paleta-de-comandos')
      await page.keyboard.press('Escape')

      const root = page.locator('#root > div').first()
      await root.dispatchEvent('contextmenu', { clientX: 90, clientY: 120 })
      const menu = page.getByRole('menu')
      await expect(menu).toBeVisible()
      await shot(page, lang, 'shell/menu-de-contexto')
      await menu.getByRole('menuitem', { name: lang.t['shell.menu.history'] }).click()
      await expect(page.locator('[role="dialog"][aria-labelledby="chat-history-title"]')).toBeVisible()
      await shot(page, lang, 'shell/historico')
      await page.keyboard.press('Escape')

      await page.keyboard.press('b')
      await expect(page.getByTestId('emote-wheel')).toBeVisible()
      await page.getByTestId('emote-six-seven').hover()
      await shot(page, lang, 'shell/roda-de-emotes')
      await page.keyboard.press('Escape')

      await tool(page, 'match_effect', { text: '/matrix' })
      await page.waitForTimeout(2_500) // the rain fills the window
      await shot(page, lang, 'shell/efeito-matrix')
      await tool(page, 'match_effect', { text: '/matrix' })

      llm.setChatDelay(20_000)
      void page.evaluate((text) => void (window as never as Bridge).electronAPI.runtime.sendChatMessage(text), lang.question)
      await expect(page.getByText(new RegExp(lang.t['shell.presence.thinking'], 'i')).first()).toBeVisible()
      await shot(page, lang, 'shell/pensando')
    })

    test('listening', async ({ app }) => {
      const page = await start(app, lang)
      await enableShellChrome(page)
      await save(page, 'voice.inputMode', 'continuous')
      await save(page, 'voice.sttEnabled', true)
      const waveform = page.getByTestId('voice-waveform')
      await expect
        .poll(async () => {
          await page.evaluate(() => {
            type Bus = { publish: (state: { level: number; hearing: boolean }) => void }
            ;(window as unknown as { __mikaMicBus?: Bus }).__mikaMicBus?.publish({ level: 0.35, hearing: true })
          })
          return waveform.getAttribute('data-hearing')
        })
        .toBe('true')
      await page.screenshot({ path: join(__dirname, '../../../../docs/screenshots', lang.dir, 'shell/ouvindo.png') })
    })

    test('settings', async ({ app }) => {
      test.setTimeout(900_000)
      const page = await start(app, lang)
      await save(page, 'privacy.screenCapture', true)
      await save(page, 'vision.enabled', true)
      await save(page, 'gamer-companion.copilotEnabled', true)
      for (const fact of lang.facts) await tool(page, 'memory_console', { action: 'add_fact', fact })
      for (const [locationName, description, connections, importantItems] of lang.places) {
        await tool(page, 'game_knowledge', {
          action: 'memorize_location',
          game: 'Hollow Knight',
          locationName,
          description,
          connections,
          importantItems,
        })
      }
      const [name, prompt] = lang.routine
      await tool(page, 'routine', { action: 'create', name, prompt, kind: 'interval', amount: 2, unit: 'hours' })

      const settings = await openSettings(app, page, lang)
      for (const [section, tabs] of SETTINGS_TABS) {
        for (const [tab, file] of Object.entries(tabs)) {
          await openTab(settings, lang, section, tab)
          await shot(settings, lang, `settings/${file}`)
          if (tab !== 'computer-use') continue
          await save(settings, 'computer-use.enabled', true)
          await shot(settings, lang, 'features/controle-do-pc')
          await save(settings, 'computer-use.enabled', false)
        }
      }

      await openTab(settings, lang, 'interacao', 'gamer-companion')
      const copilot = settings.getByText(lang.t['settings.gamerCompanion.field.copilotEnabled.label']).first()
      await copilot.scrollIntoViewIfNeeded()
      await shot(settings, lang, 'features/co-piloto-de-jogo')
      const map = settings.getByTestId('discoveries-map')
      await map.scrollIntoViewIfNeeded()
      await shot(settings, lang, 'features/mapa-de-descobertas')

      await openTab(settings, lang, 'cognicao', 'brain')
      const facts = settings.getByLabel(lang.t['settings.memory.panel.factsFilterAriaLabel'])
      await facts.evaluate((el) => el.scrollIntoView({ block: 'center' }))
      await shot(settings, lang, 'features/painel-memoria')
      await save(settings, 'privacy.passengerMode', true)
      const notice = settings.getByText(lang.t['settings.memory.panel.passengerNotice'])
      await notice.evaluate((el) => el.scrollIntoView({ block: 'center' }))
      await shot(settings, lang, 'features/painel-memoria-passageiro')
    })

    test('daily summary on the edge dock', async ({ app, llm }) => {
      const page = await start(app, lang)
      llm.setReply(lang.recap)
      const today = () => clickDockButton(page, lang.t['shell.edgeDock.quick.today'])
      const moment = (type: string, description: string) =>
        callE2eHook(page, 'publish-event', {
          eventKey: 'steam:game-moment',
          payload: { game: 'Hollow Knight', type, description, source: 'vision', at: Date.now() },
        })
      await save(page, 'gamer-companion.gameWatcherIntervalSeconds', 10)
      await save(page, 'app.miniModeStyle', 'dock-right')
      await callE2eHook(page, 'set-active-window', { title: 'Hollow Knight', owner: 'hollowknight' })
      await page.evaluate(() => (window as never as Bridge).electronAPI.shell.window.setMiniMode(true))
      const card = page.locator('article', { hasText: 'Hollow Knight' }).last()
      await expect(async () => {
        await moment('victory', lang.victory)
        await today()
        await expect(card).toContainText(lang.victory, { timeout: 4_000 })
      }).toPass({ timeout: 90_000 })
      // Each press adds a card: start both pictures from an empty dock.
      const dismiss = page.getByTitle(lang.t['shell.thought.dismiss'])
      const askAgain = async () => {
        while ((await dismiss.count()) > 0) await dismiss.first().click({ force: true })
        await today()
        await expect(card).toContainText(lang.victory)
        await expect(page.getByText(lang.recap)).toBeVisible()
      }
      await moment('death', lang.death)
      await askAgain()
      await shot(page, lang, 'features/resumo-diario')
      await clickDockButton(page, lang.t['shell.edgeDock.quick.passenger'])
      await askAgain()
      await shot(page, lang, 'features/resumo-diario-passageiro')
    })

    test('media reaction on the edge dock', async ({ app, llm }) => {
      const page = await start(app, lang)
      llm.setReply(lang.reply)
      await save(page, 'privacy.screenCapture', true)
      await save(page, 'vision.enabled', true)
      await save(page, 'vision.mediaReactions', true)
      await save(page, 'app.miniModeStyle', 'dock-right')
      await save(page, 'app.miniMode', true)
      await callE2eHook(page, 'set-active-window', { title: 'Trailer GTA VI - YouTube — Mozilla Firefox', owner: 'firefox' })
      await expect(page.getByRole('article').filter({ hasText: 'Trailer GTA VI' })).toBeVisible({ timeout: 90_000 })
      await shot(page, lang, 'features/reacao-tempo-real')
    })

    test('floating widgets', async ({ app }) => {
      const page = await start(app, lang)
      const views = await page.evaluate(async () => {
        type Catalog = { views: { pluginId: string; id: string }[] }
        const runtime = (window as never as Bridge).electronAPI.runtime as unknown as { getPluginUi: () => Promise<Catalog> }
        return (await runtime.getPluginUi()).views
      })
      const files: Record<string, string> = { hud: 'widget-hud-jogo', games: 'widget-mini-games', catalog: 'widget-catalogo-pessoas' }
      for (const view of views) {
        console.log(`view ${view.pluginId}/${view.id}`)
        const file = Object.entries(files).find(([key]) => view.id.includes(key))?.[1]
        if (!file) continue
        const opened = app.waitForEvent('window')
        await page.evaluate((v) => (window as never as Bridge).electronAPI.shell.pluginViews.open(v), { pluginId: view.pluginId, viewId: view.id })
        const widget = await opened
        await widget.setViewportSize({ width: 1180, height: 760 })
        await shot(widget, lang, `features/${file}`)
        await widget.close()
      }
    })

    test('wizard', async ({ app, llm }) => {
      const page = await start(app, lang)
      llm.setReply(lang.welcome)
      const opened = app.waitForEvent('window')
      await save(page, 'setup.wizardCompleted', false)
      const wizard = await opened
      await wizard.setViewportSize({ width: 1280, height: 860 })
      await page.goto('about:blank') // same as the settings window: one 3D avatar at a time
      // The last step downloads a 125 MB model: answer that call later, so the picture shows it in progress.
      await wizard.route('**/__e2e/invoke', async (route) => {
        if (/embedding/i.test(route.request().postData() ?? '')) await new Promise((done) => setTimeout(done, 20_000))
        await route.fallback()
      })
      const copy = lang.wizard
      const steps = [
        ['01-language', copy.language.title, copy.language.continue],
        ['02-avatar', copy.avatar.title, copy.avatar.continue],
        ['03-llm', copy.llm.title, copy.llm.continue],
        ['04-tts', copy.tts.title, copy.tts.complete],
        ['05-stt', copy.stt.title, copy.stt.complete],
        ['06-embedding', copy.embedding.title, copy.embedding.continue],
        ['07-privacy', copy.privacy.title, copy.privacy.continue],
        ['08-identity', copy.identity.title, copy.identity.continue],
      ] as const
      for (const [file, title, next] of steps) {
        await expect(wizard.getByText(title)).toBeVisible()
        await shot(wizard, lang, `wizard/${file}`)
        await wizard.getByRole('button', { name: next, exact: true }).click()
      }
      await expect(wizard.getByText(copy.done.badge)).toBeVisible()
      await waitForUiIdle(wizard)
      await wizard.screenshot({ path: join(__dirname, '../../../../docs/screenshots', lang.dir, 'wizard/09-done.png') })
    })
  })
}
