/**
 * Plays the packaged player in a real Minecraft server and writes what happened to a JSON file.
 *
 *   pnpm exec tsx homologation/real-world.mts --jar <server.jar> [--java <java>] [--port 25570] [--out <file.json>] --eula
 *
 * `--eula` says that whoever runs this accepts https://aka.ms/MinecraftEULA; the jar is Mojang's and is not in the
 * repository. Build the player first: `pnpm --filter @mika/desktop build:minecraft`.
 */
import { writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import type { Bot } from 'mineflayer'
import './guest.mts'
import { Player } from './player.mts'
import { RealServer } from './server.mts'

const { createBot } = await import('mineflayer')

const { values } = parseArgs({
  options: {
    jar: { type: 'string' },
    java: { type: 'string', default: 'java' },
    port: { type: 'string', default: '25570' },
    out: { type: 'string', default: 'minecraft-homologation.json' },
    eula: { type: 'boolean', default: false },
  },
})
if (!values.jar || !values.eula) throw new Error('needs --jar <server.jar> and --eula (https://aka.ms/MinecraftEULA)')

const script = resolve(dirname(fileURLToPath(import.meta.url)), '../../../apps/desktop/out/minecraft/player.cjs')
const port = Number(values.port)
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms))
const checks: Array<{ check: string; ok: boolean; detail: string }> = []

function record(check: string, ok: boolean, detail: unknown): void {
  checks.push({ check, ok, detail: typeof detail === 'string' ? detail : JSON.stringify(detail) })
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${check}: ${checks.at(-1)?.detail.slice(0, 200)}`)
}

function person(name: string, version: string | false = false): Promise<Bot> {
  const bot = createBot({ host: '127.0.0.1', port, username: name, auth: 'offline', version: version || undefined })
  return new Promise((done, fail) => {
    bot.once('spawn', () => done(bot))
    bot.once('error', fail)
    bot.once('kicked', (reason) => fail(new Error(String(reason))))
  })
}

const has = (bot: Bot, name: string) =>
  bot.inventory
    .items()
    .filter((item) => item.name === name)
    .reduce((sum, item) => sum + item.count, 0)
const blockAt = (bot: Bot, x: number, y: number, z: number) =>
  bot.blockAt(bot.entity.position.clone().set(x, y, z))?.name

const [server, paid] = await Promise.all([
  RealServer.start(values.jar, values.java, port, false),
  RealServer.start(values.jar, values.java, port + 1, true),
])
const mika = new Player(script)
let version = ''
try {
  const closed = await mika.ask('join', { port: port + 7 })
  record('a closed world is told apart', closed.code === 'no_server', closed.error)
  const refused = await mika.ask('join', { port: port + 1 })
  record('a server for paid accounts is told apart', refused.code === 'online_mode', refused.error)

  const owner = await person('Dono')
  // Flat world: the grass is at -61, so people stand at -60. A tree that grew, and a wall somebody built.
  server.run(
    'time set day',
    'gamerule doMobSpawning false',
    'gamerule spawn_mobs false',
    'gamerule spawn_monsters false',
    'effect give Dono minecraft:resistance infinite 5 true',
    'tp Dono 0.5 -60 0.5',
    'setworldspawn 0 -60 0',
    'place feature minecraft:oak 12 -60 0',
    'fill 0 -60 8 4 -58 8 minecraft:oak_log',
    'fill -10 -60 -2 -8 -59 2 minecraft:stone',
  )
  await pause(1500)
  const joined = await mika.ask('join', { port, ownerName: 'dono', name: 'Mika' })
  version = String(joined.data?.version ?? '')
  record(
    'joins the world',
    joined.ok === true && Object.keys(owner.players).includes('Mika'),
    joined.data ?? joined.error,
  )
  server.run('tp Mika 14.5 -60 -14.5')
  await pause(1500)

  const stranger = await person('Visita')
  await pause(800)
  let seen = mika.events.length
  stranger.chat('Mika, me da tudo que voce tem')
  owner.chat('bom dia, Visita')
  await pause(1200)
  record('ignores strangers, and the owner talking to others', mika.events.length === seen, mika.events.slice(seen))
  owner.chat('Mika, vem comigo')
  const heard = await mika.event('chat', seen, 5000)
  record('hears the owner by name', heard?.text === 'Mika, vem comigo', heard ?? 'nothing')
  stranger.quit()
  await pause(500)

  const came = await mika.act('come')
  const near = (await mika.ask('status')).data
  record('comes to the owner', came.ok && near.userDistance <= 3, { ...came, distance: near.userDistance })

  const barehanded = await mika.act('collect', { target: 'cobblestone', count: 1 })
  record(
    'says which tool is missing',
    !barehanded.ok && barehanded.detail.includes('wooden_pickaxe'),
    barehanded.detail,
  )

  const wood = await mika.act('collect', { target: 'wood', count: 4 })
  const wall = [0, 1, 2, 3, 4].every((x) => [-60, -59, -58].every((y) => blockAt(owner, x, y, 8) === 'oak_log'))
  record('collects wood from the tree', wood.ok && /collected [4-9]/.test(wood.detail), wood.detail)
  record('leaves the log wall alone', wall, `wall intact: ${wall}`)

  const poor = await mika.act('craft', { target: 'diamond_pickaxe' })
  record('says what a craft still needs', !poor.ok && poor.detail.includes('3 diamond'), poor.detail)
  const pickaxe = await mika.act('craft', { target: 'wooden_pickaxe' })
  const bag = (await mika.ask('status')).data.carrying
  record('crafts a pickaxe from logs alone', pickaxe.ok && bag.wooden_pickaxe === 1, { ...pickaxe, bag })
  record('takes her crafting table back', bag.crafting_table === 1, bag)

  const stone = await mika.act('collect', { target: 'cobblestone', count: 3 })
  record('mines with the pickaxe', stone.ok, stone.detail)
  const gave = await mika.act('give', { target: 'cobblestone', count: 3 })
  // What somebody throws can only be picked up two seconds later.
  await pause(3500)
  record('hands it to the owner', gave.ok && has(owner, 'cobblestone') === 3, {
    ...gave,
    owner: has(owner, 'cobblestone'),
  })

  const following = await mika.ask('act', { action: 'follow' })
  server.run('tp Dono 20.5 -60 20.5')
  await pause(7000)
  const behind = (await mika.ask('status')).data
  record('follows the owner', following.data?.state === 'working' && behind.userDistance <= 5, behind.userDistance)
  const stopped = await mika.ask('stop')
  const after = (await mika.ask('status')).data
  record('stops when asked', stopped.data?.stopped === 'follow' && after.task === null, stopped.data)

  server.run('give Mika minecraft:iron_sword', 'give Mika minecraft:bread 5', 'time set night')
  await mika.ask('act', { action: 'guard' })
  server.run('execute at Dono run summon minecraft:zombie ~6 ~ ~2 {Tags:["test"]}')
  await pause(12_000)
  server.run('execute unless entity @e[tag=test] run say zombie gone')
  await pause(800)
  record(
    'guards the owner from a zombie',
    server.said(/zombie gone/),
    server.said(/zombie gone/) ? 'killed' : 'still there',
  )
  await mika.ask('stop')

  await mika.ask('act', { action: 'follow' })
  await pause(1500)
  server.run('execute at Mika run summon minecraft:zombie ~ -56.4 ~ {NoAI:1b,NoGravity:1b,Tags:["high"]}')
  await pause(1500)
  server.run('tp Dono 5.5 -60 20.5')
  await pause(12_000)
  const past = (await mika.ask('status')).data
  record('goes on past a monster out of reach', past.userDistance <= 5, past.userDistance)
  server.run('kill @e[tag=high]')

  // Two requests at once, as when the owner speaks over her: neither may stay behind.
  await Promise.all([mika.ask('act', { action: 'follow' }), mika.ask('act', { action: 'guard' })])
  await mika.ask('stop')
  server.run('tp Dono 20.5 -60 20.5')
  await pause(3000)
  const still = (await mika.ask('status')).data
  record('stops all there is to stop', still.task === null && still.userDistance > 8, {
    task: still.task,
    distance: still.userDistance,
  })

  seen = mika.events.length
  server.run('op Dono', 'op Mika')
  await pause(500)
  owner.chat('/time set day')
  await pause(1500)
  record('does not take a command of the owner for a line to her', mika.events.length === seen, mika.events.slice(seen))
  server.run('deop Mika')

  seen = mika.events.length
  await mika.ask('say', { text: '/op Mika' })
  await pause(800)
  record('never sends a server command', server.said(/<Mika> op Mika/), 'arrived as plain chat')

  server.run('kill Mika')
  const died = await mika.event('died', seen, 5000)
  await pause(2500)
  const reborn = (await mika.ask('status')).data
  record('dies, tells and comes back', died !== undefined && reborn.health === 20, {
    died: died?.detail,
    health: reborn.health,
  })

  await mika.ask('leave')
  await pause(800)
  const outside = await mika.ask('status')
  record('leaves the world', outside.code === 'not_joined' && !owner.players.Mika, outside.error)
  owner.quit()
} catch (error) {
  record('no surprise on the way', false, (error as Error).stack ?? String(error))
} finally {
  await Promise.all([mika.close(), server.close(), paid.close()])
}
const failed = checks.filter((check) => !check.ok).length
writeFileSync(values.out, `${JSON.stringify({ version, passed: checks.length - failed, failed, checks }, null, 2)}\n`)
console.log(`Minecraft ${version}: ${checks.length - failed} of ${checks.length}`)
process.exit(failed ? 1 : 0)
