/**
 * site:build — monta o site de divulgação (GitHub Pages) em `out/site`, uma página por idioma.
 *
 * As imagens vêm de `docs/` na hora do build em vez de serem duplicadas em `site/`: um print novo
 * do README entra no site no próximo deploy, sem segunda cópia para esquecer de atualizar.
 */
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { generatedValues, keyErrors, LOCALES, loadDict, render, TEMPLATE_LANG } from './site-i18n.mts'

const OUT = 'out/site'

const ASSETS: Record<string, string> = {
  'logo-240.png': 'docs/assets/logo-240.png',
  'logo-512.png': 'docs/assets/logo-512.png',
  'mika-3d-keyart.webp': 'docs/assets/mika-3d-keyart.webp',
  'mika-pixel-keyart.webp': 'docs/assets/mika-pixel-keyart.webp',
  'mika-anime-keyart.webp': 'docs/assets/mika-anime-keyart.webp',
}

// Mesmo nome de destino para os dois conjuntos de prints: o template aponta para `{{shots}}<nome>`.
const SHOT_SOURCES = { 'pt-BR': 'docs/screenshots/readme-pt-BR', en: 'docs/screenshots/readme' }
const SHOTS: Record<string, string> = {
  'chat.png': 'shell/chat.png',
  'ouvindo.png': 'shell/ouvindo.png',
  'pensando.png': 'shell/pensando.png',
  'efeito-matrix.png': 'shell/efeito-matrix.png',
  'memoria.png': 'features/painel-memoria.png',
  'copiloto.png': 'features/co-piloto-de-jogo.png',
  'controle-pc.png': 'features/controle-do-pc.png',
  'minijogos.png': 'features/widget-mini-games.png',
  'wizard-avatar.png': 'wizard/02-avatar.png',
  'wizard-llm.png': 'wizard/03-llm.png',
  'wizard-pronto.png': 'wizard/09-done.png',
}

function imageCopies(): [string, string][] {
  const copies = Object.entries(ASSETS).map(([name, source]): [string, string] => [source, join('img', name)])
  for (const [set, root] of Object.entries(SHOT_SOURCES)) {
    for (const [name, source] of Object.entries(SHOTS)) copies.push([`${root}/${source}`, join('img/shots', set, name)])
  }
  return copies
}

function fail(title: string, lines: string[]): never {
  console.error(`site:build — ${title}:\n${lines.join('\n')}`)
  process.exit(1)
}

const template = readFileSync('site/index.template.html', 'utf8')
const dicts = new Map(LOCALES.map((locale) => [locale.code, loadDict(locale.code)]))
const generatedKeys = Object.keys(generatedValues(LOCALES[0]))
const errors = keyErrors(template, dicts, generatedKeys)
if (!template.includes(TEMPLATE_LANG)) errors.push(`template sem ${TEMPLATE_LANG}`)
if (errors.length > 0) fail('traduções inconsistentes', errors)

const copies = imageCopies()
const missing = copies.map(([source]) => source).filter((source) => !existsSync(source))
if (missing.length > 0) fail('imagens ausentes', missing)

rmSync(OUT, { recursive: true, force: true })
mkdirSync(OUT, { recursive: true })
for (const file of ['styles.css', 'main.js']) cpSync(join('site', file), join(OUT, file))
for (const [source, target] of copies) {
  mkdirSync(dirname(join(OUT, target)), { recursive: true })
  cpSync(source, join(OUT, target))
}
for (const locale of LOCALES) {
  const values = { ...dicts.get(locale.code), ...generatedValues(locale) }
  mkdirSync(join(OUT, locale.dir), { recursive: true })
  writeFileSync(join(OUT, locale.dir, 'index.html'), render(template, values))
}

console.log(`site:build — ${LOCALES.length} idiomas, ${copies.length} imagens em ${OUT}`)
