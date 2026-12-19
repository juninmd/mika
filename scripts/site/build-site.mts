/**
 * site:build — monta o site de divulgação (GitHub Pages) em `out/site`.
 *
 * As imagens vêm de `docs/` na hora do build em vez de serem duplicadas em `site/`: um print novo
 * do README entra no site no próximo deploy, sem segunda cópia para esquecer de atualizar.
 */
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'

const OUT = 'out/site'
const SHOTS = 'docs/screenshots/readme-pt-BR'

const IMAGES: Record<string, string> = {
  'logo-240.png': 'docs/assets/logo-240.png',
  'logo-512.png': 'docs/assets/logo-512.png',
  'mika-avatar.png': 'docs/assets/mika-avatar.png',
  'mika-3d-keyart.webp': 'docs/assets/mika-3d-keyart.webp',
  'mika-pixel-keyart.webp': 'docs/assets/mika-pixel-keyart.webp',
  'mika-anime-keyart.webp': 'docs/assets/mika-anime-keyart.webp',
  'chat.png': `${SHOTS}/shell/chat.png`,
  'ouvindo.png': `${SHOTS}/shell/ouvindo.png`,
  'pensando.png': `${SHOTS}/shell/pensando.png`,
  'efeito-matrix.png': `${SHOTS}/shell/efeito-matrix.png`,
  'memoria.png': `${SHOTS}/features/painel-memoria.png`,
  'copiloto.png': `${SHOTS}/features/co-piloto-de-jogo.png`,
  'controle-pc.png': `${SHOTS}/features/controle-do-pc.png`,
  'minijogos.png': `${SHOTS}/features/widget-mini-games.png`,
  'wizard-avatar.png': `${SHOTS}/wizard/02-avatar.png`,
  'wizard-llm.png': `${SHOTS}/wizard/03-llm.png`,
  'wizard-pronto.png': `${SHOTS}/wizard/09-done.png`,
}

rmSync(OUT, { recursive: true, force: true })
cpSync('site', OUT, { recursive: true })
mkdirSync(join(OUT, 'img'), { recursive: true })

const missing = Object.values(IMAGES).filter((source) => !existsSync(source))
if (missing.length > 0) {
  console.error(`site:build — imagens ausentes:\n${missing.join('\n')}`)
  process.exit(1)
}
for (const [name, source] of Object.entries(IMAGES)) cpSync(source, join(OUT, 'img', name))

console.log(`site:build — ${Object.keys(IMAGES).length} imagens em ${OUT}`)
