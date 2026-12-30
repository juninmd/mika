/**
 * Bundles `packages/minecraft-player` into `out/minecraft`, a resource of the installer: `player.cjs`, run by the
 * Node of the user's computer, and the tables of the Minecraft versions it plays.
 *
 * `minecraft-data` carries every version ever released (530 MB). Only the tables of the versions below are copied,
 * outside the bundle, because each world reads just its own.
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build, type Plugin } from 'esbuild'
import { PAID_ACCOUNT_LIBRARIES, PAID_ACCOUNT_STAND_IN } from '../../../packages/minecraft-player/paid-accounts.mts'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const player = resolve(root, '../../packages/minecraft-player')
const out = resolve(root, 'out/minecraft')
const requireFromPlayer = createRequire(resolve(player, 'package.json'))
const dataRoot = dirname(requireFromPlayer.resolve('minecraft-data/package.json'))

/** The oldest version she plays: what still has servers and mod packs. */
const OLDEST_DATA_VERSION = 3465 // 1.20.1

type DataPaths = Record<string, Record<string, string>>
type Version = { minecraftVersion: string; dataVersion?: number }

const readData = <T,>(path: string) =>
  JSON.parse(readFileSync(resolve(dataRoot, 'minecraft-data/data', path), 'utf8')) as T

function tablesNeeded(): Set<string> {
  const paths = readData<{ pc: DataPaths }>('dataPaths.json').pc
  const age = new Map(
    readData<Version[]>('pc/common/protocolVersions.json').map((v) => [v.minecraftVersion, v.dataVersion]),
  )
  const recent = Object.keys(paths).filter((version) => (age.get(version) ?? 0) >= OLDEST_DATA_VERSION)
  if (recent.length === 0) throw new Error('minecraft-data has no table of the versions she plays')
  console.log(`minecraft: ${recent.join(', ')}`)
  return new Set(
    recent.flatMap((version) => Object.entries(paths[version]).map(([table, from]) => `${from}/${table}.json`)),
  )
}

function minecraftData(): Plugin {
  const needed = tablesNeeded()
  const copied = new Set<string>()
  return {
    name: 'minecraft-data',
    setup(bundle) {
      bundle.onResolve({ filter: /\.json$/ }, ({ path, resolveDir }) => {
        const file = relative(resolve(dataRoot, 'minecraft-data/data'), resolve(resolveDir, path)).replaceAll('\\', '/')
        if (file.startsWith('..') || file.includes('/common/')) return undefined
        if (!needed.has(file)) return { path: file, namespace: 'left-out' }
        copied.add(file)
        return { path: `./data/${file}`, external: true }
      })
      bundle.onLoad({ filter: /.*/, namespace: 'left-out' }, () => ({
        contents: 'module.exports = undefined',
        loader: 'js',
      }))
      bundle.onEnd(() => {
        for (const file of copied) {
          const target = resolve(out, 'data', file)
          mkdirSync(dirname(target), { recursive: true })
          writeFileSync(target, JSON.stringify(readData(file)))
        }
      })
    },
  }
}

const paidAccounts: Plugin = {
  name: 'paid-accounts',
  setup(bundle) {
    bundle.onResolve({ filter: PAID_ACCOUNT_LIBRARIES }, ({ path }) => ({ path, namespace: 'paid-accounts' }))
    bundle.onLoad({ filter: /.*/, namespace: 'paid-accounts' }, () => ({
      contents: PAID_ACCOUNT_STAND_IN,
      loader: 'js',
    }))
  },
}

rmSync(out, { recursive: true, force: true })
await build({
  entryPoints: [resolve(player, 'src/game/main.ts')],
  outfile: resolve(out, 'player.cjs'),
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  minify: true,
  keepNames: true,
  legalComments: 'none',
  logLevel: 'error',
  plugins: [minecraftData(), paidAccounts],
})
