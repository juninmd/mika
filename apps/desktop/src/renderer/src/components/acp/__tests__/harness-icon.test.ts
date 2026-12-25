import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { harnessLogo } from '../HarnessIcon'

const DETECT = resolve(__dirname, '../../../../../../src-tauri/src/modules/integrations/acp/detect.rs')

/** `id`/`name` pairs of the Rust catalog: the agents Mika configures by herself. */
function catalog(): [string, string][] {
  const source = readFileSync(DETECT, 'utf8')
  const body = source.slice(source.indexOf('const CATALOG'), source.indexOf('];', source.indexOf('const CATALOG')))
  return [...body.matchAll(/(?:native\(|id: )"([^"]+)",\s*(?:name: )?"([^"]+)"/g)].map(([, id, name]) => [
    id as string,
    name as string,
  ])
}

describe('harness logos', () => {
  it('has a distinct logo for every agent the backend can detect', () => {
    const agents = catalog()
    expect(agents.length).toBeGreaterThan(10)
    expect(agents.filter(([id, name]) => !harnessLogo(id, name))).toEqual([])
    expect(new Set(agents.map(([id, name]) => harnessLogo(id, name))).size).toBe(agents.length)
  })

  it('recognizes a renamed agent and does not guess for an unknown one', () => {
    expect(harnessLogo('trabalho', 'Claude do trabalho')).toBe(harnessLogo('claude'))
    expect(harnessLogo('codex', 'Rival do Claude')).toBe(harnessLogo('codex'))
    expect(harnessLogo('meu-agente', 'Precursor')).toBeNull()
  })
})
