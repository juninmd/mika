import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/**
 * `main.tsx` imports Sonido's CSS per component (`css/<Name>.css`), not the whole `styles.css`.
 * A Sonido component rendered without its sheet still mounts, with no error, and shows up as
 * unstyled markup. This test is the gate: every runtime import from `@juninmd/sonido` in the UI
 * sources must have its sheet imported by the entry.
 */
const HERE = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(HERE, '../../../../../..')
const MAIN_PATH = resolve(HERE, '../main.tsx')
const SONIDO_CSS_DIR = resolve(REPO_ROOT, 'apps/desktop/node_modules/@juninmd/sonido/dist/css')

const SCAN_ROOTS = [
  resolve(HERE, '../..'),
  resolve(HERE, '../../../features'),
  resolve(REPO_ROOT, 'packages/sdk-ui/src'),
]

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry === 'dist' || entry === '__tests__') continue
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) walk(full, out)
    else if (extname(full) === '.ts' || extname(full) === '.tsx') out.push(full)
  }
  return out
}

const SONIDO_IMPORT = /import\s*\{([^}]*)\}\s*from\s*'@juninmd\/sonido'/g

function runtimeSonidoImports(): Set<string> {
  const names = new Set<string>()
  for (const file of SCAN_ROOTS.flatMap((root) => walk(root))) {
    for (const match of readFileSync(file, 'utf8').matchAll(SONIDO_IMPORT)) {
      for (const raw of match[1].split(',')) {
        const spec = raw.trim()
        if (!spec || spec.startsWith('type ')) continue
        names.add(spec.split(/\s+as\s+/)[0].trim())
      }
    }
  }
  return names
}

const mainSource = readFileSync(MAIN_PATH, 'utf8')
const importedSheets = new Set(
  [...mainSource.matchAll(/import '@juninmd\/sonido\/css\/([\w-]+)\.css'/g)].map((m) => m[1]),
)

describe('Sonido stylesheets', () => {
  it('loads the base sheet (tokens, themes, base and motion layers)', () => {
    expect(importedSheets.has('base')).toBe(true)
  })

  it('imports the sheet of every Sonido component the UI renders', () => {
    const components = [...runtimeSonidoImports()]
    expect(components.length).toBeGreaterThan(0)
    const missing = components.filter((name) => !importedSheets.has(name))
    expect(missing).toEqual([])
  })

  it('only names sheets the installed Sonido ships', () => {
    const unknown = [...importedSheets].filter((name) => !existsSync(join(SONIDO_CSS_DIR, `${name}.css`)))
    expect(unknown).toEqual([])
  })
})
