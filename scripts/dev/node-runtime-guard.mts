import path from 'node:path'
import { fileURLToPath } from 'node:url'

const MIN_NODE: readonly [number, number] = [26, 14]

const isBelowFloor = (version: string) => {
  const [major = 0, minor = 0] = version.split('.').map(Number)
  return major < MIN_NODE[0] || (major === MIN_NODE[0] && minor < MIN_NODE[1])
}

/**
 * Bloqueia `pnpm dev` num Node.js fora do piso de `engines` (`^26.14.0`) — o pnpm só avisa, não
 * barra. Sobrevive à migração para Tauri porque `tauri dev` ainda sobe o renderer via Vite.
 */
export function getDevRuntimeError(version = process.versions.node): string | null {
  if (isBelowFloor(version)) {
    return `[dev] Node.js ${version} is below the engines floor (^26.14.0). Upgrade to Node.js 26.14+ LTS.`
  }

  return null
}

const entryFile = process.argv[1]

if (entryFile && path.resolve(entryFile) === fileURLToPath(import.meta.url)) {
  const runtimeError = getDevRuntimeError()
  if (runtimeError) {
    console.error(runtimeError)
    process.exitCode = 1
  }
}
