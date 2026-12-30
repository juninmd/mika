import { join } from 'node:path'
import type { Page } from '@playwright/test'
import { Player } from '../../../../packages/minecraft-player/homologation/player.mts'
import { RealServer } from '../../../../packages/minecraft-player/homologation/server.mts'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { openSettings, openTab, save } from '../fixtures/settings-tab'
import { waitForUiIdle } from '../fixtures/settled'
import { expect, freePort, test } from '../fixtures/tauri-app'

// Mika inside a Minecraft world. The second test needs Mojang's server, which is not in the repository:
// MIKA_MINECRAFT_JAR=<server.jar> [MIKA_MINECRAFT_JAVA=<java>] (running it accepts https://aka.ms/MinecraftEULA).
const JAR = process.env.MIKA_MINECRAFT_JAR
const JAVA = process.env.MIKA_MINECRAFT_JAVA ?? 'java'
const PLAYER = join(__dirname, '../../out/minecraft/player.cjs')

type Runtime = { sendChatMessage(text: string): Promise<{ content: string }> }

const say = (page: Page, text: string) =>
  page.evaluate(
    (words) => (window as unknown as { electronAPI: { runtime: Runtime } }).electronAPI.runtime.sendChatMessage(words),
    text,
  )

async function shoot(settings: Page, name: string) {
  await waitForUiIdle(settings)
  await settings.screenshot({ path: artifactPath(`${name}.png`) })
}

test('the tab turns her on and says what is wrong when the world is closed', async ({ app }) => {
  test.setTimeout(180_000)
  const { page, settings } = await openSettings(app, async (page) => save(page, 'minecraft.port', await freePort()))
  await openTab(settings, 'Minecraft')
  const join = settings.getByRole('button', { name: 'Entrar no mundo' })
  await expect(settings.getByText('Desligado', { exact: true })).toBeVisible()
  await expect(join, 'nothing to press while it is off').toBeHidden()

  const refused = await page.evaluate(() =>
    (window as any).electronAPI.runtime.executeTool('minecraft', { action: 'join' }),
  )
  expect(refused).toMatchObject({ success: false, errorCode: 'disabled' })

  await settings.getByRole('switch', { name: 'Jogar Minecraft com você' }).click()
  await join.click()
  await expect(settings.getByRole('alert')).toContainText('Nada respondeu nesse endereço', { timeout: 60_000 })
  await expect(settings.getByText('Fora do mundo')).toBeVisible()
  await shoot(settings, 'minecraft-1-closed-world')
  writeArtifact('minecraft-closed-world', { refusedWhileOff: refused, alertShown: true })
})

test('she joins when asked, works, tells when it is done and answers in the chat of the game', async ({ app, llm }) => {
  test.skip(!JAR, 'needs MIKA_MINECRAFT_JAR')
  test.setTimeout(420_000)
  const port = await freePort()
  const server = await RealServer.start(JAR as string, JAVA, port, false)
  const owner = new Player(PLAYER)
  try {
    expect((await owner.ask('join', { port, name: 'Dono', defends: false })).ok).toBe(true)
    server.run(
      'gamerule doMobSpawning false',
      'gamerule spawn_mobs false',
      'time set day',
      'effect give Dono minecraft:resistance infinite 5 true',
      'tp Dono 0.5 -60 0.5',
      'setworldspawn 3 -60 3',
      'place feature minecraft:oak 8 -60 0',
    )
    const { page, settings } = await openSettings(app, async (page) => {
      for (const [path, value] of Object.entries({ enabled: true, port, ownerNickname: 'Dono' })) {
        await save(page, `minecraft.${path}`, value)
      }
    })
    await openTab(settings, 'Minecraft')

    llm.scriptTurn('entra no meu mundo', [
      { call: { name: 'minecraft', args: { action: 'join' } } },
      { reply: 'Cheguei! Que mundo bonito.' },
    ])
    expect((await say(page, 'entra no meu mundo')).content).toContain('Cheguei')
    await expect(settings.getByText('No mundo', { exact: true })).toBeVisible({ timeout: 60_000 })
    expect(server.said(/Mika joined the game/)).toBe(true)

    // Long work: the answer comes at once, and the end of it by itself.
    llm.scriptTurn('pega 3 madeiras', [
      { call: { name: 'minecraft', args: { action: 'collect', target: 'wood', count: 3 } } },
      { reply: 'Já tô indo na árvore.' },
    ])
    llm.scriptTurn('You finished what you were doing: collect 3 wood', [{ reply: 'Peguei as três madeiras!' }])
    const from = llm.requests.length
    expect((await say(page, 'pega 3 madeiras')).content).toContain('indo na árvore')
    await expect(settings.getByText('collect 3 wood')).toBeVisible({ timeout: 15_000 })
    await shoot(settings, 'minecraft-2-working')
    await expect
      .poll(() => JSON.stringify(llm.requests.slice(from)), { timeout: 120_000 })
      .toContain('You finished what you were doing: collect 3 wood')
    await expect(settings.getByRole('listitem').filter({ hasText: 'oak log ×3' })).toBeVisible({ timeout: 15_000 })
    await shoot(settings, 'minecraft-3-collected')

    // The chat of the game is off until the owner says otherwise.
    await owner.ask('say', { text: 'Mika, tá me ouvindo?' })
    await settings.waitForTimeout(3000)
    expect(JSON.stringify(llm.requests)).not.toContain('tá me ouvindo')
    await settings.getByRole('switch', { name: 'Responder no chat do jogo' }).click()
    llm.scriptTurn('cadê você', [{ reply: '/op Dono do seu ladinho!' }])
    await owner.ask('say', { text: 'Mika, cadê você?' })
    await server.waitFor(/<Mika> op Dono do seu ladinho!/, 60_000)
    // Anybody may be behind that nickname: nothing of the owner's conversation or life goes with the line.
    const asked = llm.requests.map((request) => JSON.stringify(request.body)).filter((body) => body.includes('cadê você'))
    expect(asked.length).toBeGreaterThan(0)
    for (const body of asked) expect(body).not.toMatch(/entra no meu mundo|memory_console|user_profile/)

    await settings.getByRole('button', { name: 'Sair do mundo' }).click()
    await expect(settings.getByText('Fora do mundo')).toBeVisible({ timeout: 20_000 })
    await server.waitFor(/Mika left the game/, 10_000)
    writeArtifact('minecraft-in-world', { joined: true, collected: 3, repliedInGame: true, commandsSent: server.said(/Made Dono a server operator/), left: true })
    expect(server.said(/Made Dono a server operator/), 'her words never become a command').toBe(false)
  } finally {
    await owner.close()
    await server.close()
  }
})
