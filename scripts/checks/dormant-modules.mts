/**
 * check:dormant-modules — pega módulo escrito, testado e verde que nenhum caminho de produção chama
 * (só teste importa). "Export não usado" não pega isso porque o teste conta como consumidor.
 */
import { importedBy, isSource, isTest, report, sourceRoots, type Violation, walk } from './lib.mts'

const ROOTS = sourceRoots()

// Dormência aceita, com a razão — decisão explícita no diff, não acidente silencioso.
const ACCEPTED: ReadonlyMap<string, string> = new Map([
  [
    'apps/desktop/src/shared/csp-policy.ts',
    'importado por vite.tauri.config.ts (fora de sourceRoots) para a <meta> CSP do build — não por caminho de produção dentro de src/',
  ],
  /*
   * O chokepoint do renderer é ligado por SUBSTITUIÇÃO no bundler, não por import literal: quem
   * importa `shared/electron-runtime` recebe este arquivo no lugar. Como nenhum
   * `from '...tauri-renderer-runtime'` existe no fonte, este gate só o enxerga quando um teste o
   * importa — e aí o acusa de dormente, justamente por ter ganhado teste.
   *
   * A ligação é verificável no `resolveId`/alias de `vite.tauri.config.ts`.
   *
   * Havia um segundo, `tauri-main-runtime.ts`, ligado pelo `onResolve` de `build-sidecar.mts`:
   * ele emulava a API do Electron para o backend Node rodar sob Tauri. Os dois saíram em
   * 2026-09-22 junto com o sidecar — sem processo Node, a emulação não tinha o que servir.
   */
  [
    'apps/desktop/src/shared/tauri-renderer-runtime.ts',
    'substituído por alias em vite.tauri.config.ts — quem importa shared/electron-runtime recebe este arquivo',
  ],
])

const all = ROOTS.flatMap((root) => walk(root, isSource))
const sources = all.filter((rel) => !isTest(rel))
const tests = all.filter(isTest)

const { production: importedByProduction, test: importedByTest } = importedBy(all)

const violations: Violation[] = []

for (const file of sources) {
  if (importedByProduction.has(file)) continue
  if (!importedByTest.has(file)) continue
  if (ACCEPTED.has(file)) continue

  violations.push({
    file,
    line: 1,
    message:
      'o único importador deste módulo é um teste — nenhum caminho de produção o chama. Ligue-o, apague-o, ou declare a dormência em scripts/checks/dormant-modules.mts',
  })
}

report('check:dormant-modules', violations, sources.length + tests.length)
