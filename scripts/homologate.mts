/**
 * pnpm homologate <id> | --all — homologa um módulo (ou todos), sem subir o app; prova intermediária
 * entre o gate de arquivo e o E2E completo. Provas rodam por PERFIL (`homologation/profile.mts`).
 * O relatório em `docs/homologation/<id>.json` NÃO é versionado: o hash da árvore mudava em todo PR e
 * gerava conflito entre PRs paralelos. Quem garante o estado é o CI (`pnpm homologate --all`).
 */

import { isTest, walk } from './checks/lib.mts'
import { identify, rustDirOf } from './homologation/artifact.mts'
import { configUi, contrato, fronteira, headless, importPublico, montagem, vivo } from './homologation/criteria.mts'
import { childSources, loadManifests, type Manifest, ownedBy } from './homologation/ownership.mts'
import { type CriterionResult, profileOf, verdict } from './homologation/profile.mts'
import { buildReport, renderMarkdown, writeReport } from './homologation/report.mts'

const arg = process.argv[2]
if (!arg) {
  process.stdout.write('uso: pnpm homologate <id-do-modulo> | --all\n')
  process.exit(1)
}

const entries = await loadManifests()
const sources = entries.map((entry) => entry.manifest.source)

async function homologate(manifest: Manifest): Promise<boolean> {
  const owns = ownedBy(manifest.source, sources)
  const perfil = profileOf(manifest.source, manifest.profile)

  const criterios: CriterionResult[] = [
    fronteira(manifest.id),
    vivo(manifest.source),
    await headless(manifest.contract),
  ]
  if (perfil === 'library') {
    criterios.push(await importPublico(manifest.source), montagem(manifest.source, owns))
  }
  if (perfil === 'contract') criterios.push(await importPublico(manifest.source))
  const schemaFiles = walk(manifest.source, (rel) => owns(rel) && rel.endsWith('.schema.ts') && !isTest(rel))
  if (schemaFiles.length > 0) criterios.push(await configUi(schemaFiles))
  criterios.push(contrato(manifest.source, childSources(manifest.source, sources), manifest.rust))

  const estado = verdict(perfil, criterios)
  const report = buildReport({
    id: manifest.id,
    titulo: manifest.title,
    perfil,
    artefato: identify(manifest.source, manifest.contract, owns, manifest.rust ? rustDirOf(manifest.rust) : undefined),
    criterios,
    estado,
  })
  process.stdout.write(renderMarkdown(report, writeReport(report)))
  return estado === 'aprovado'
}

const targets =
  arg === '--all'
    ? entries.map((entry) => entry.manifest)
    : entries.filter((e) => e.manifest.id === arg).map((e) => e.manifest)
if (targets.length === 0) {
  process.stdout.write(`módulo "${arg}" não encontrado entre os ${entries.length} manifestos da árvore\n`)
  process.exit(1)
}

const failed: string[] = []
for (const manifest of targets) if (!(await homologate(manifest))) failed.push(manifest.id)
if (failed.length > 0) process.stdout.write(`\nreprovados: ${failed.join(', ')}\n`)
process.exit(failed.length === 0 ? 0 : 1)
