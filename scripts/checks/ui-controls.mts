/**
 * check:ui-controls — pega controle de formulário cru (select/input/checkbox/range/switch) fora do
 * design system, exigido por AGENTS.md §3.6. Ignora `packages/sdk-ui` (dono desses elementos).
 * Exceção só entra na ALLOWLIST com arquivo + motivo.
 */
import { exists, isSource, isTest, lineOf, read, report, type Violation, walk } from './lib.mts'

const ROOTS = ['apps/desktop/src/renderer/src', 'apps/desktop/src/features']

const FEATURE_UI = /^apps\/desktop\/src\/features\/[^/]+\/renderer\//
const SHELL_UI = /^apps\/desktop\/src\/renderer\/src\//

function inScope(rel: string): boolean {
  if (!isSource(rel) || isTest(rel)) return false
  if (rel.startsWith('packages/sdk-ui/')) return false
  return SHELL_UI.test(rel) || FEATURE_UI.test(rel)
}

// arquivo → quantos controles crus pode ter e por quê (quantidade, não linha, que muda a cada edição).
const ALLOWLIST: Record<string, { count: number; reason: string }> = {
  'apps/desktop/src/renderer/src/lib/window-drag.ts': {
    count: 1,
    reason: 'seletor CSS que EXCLUI controles do arrasto da janela — não renderiza controle nenhum',
  },
  'apps/desktop/src/renderer/src/components/settings/SettingsCommandPalette.tsx': {
    count: 1,
    reason: 'busca de texto livre da paleta de comandos de settings — não é campo de configuração',
  },
  'apps/desktop/src/renderer/src/components/CommandPalette.tsx': {
    count: 1,
    reason: 'busca de texto livre da paleta de comandos global — não é campo de configuração',
  },
  'apps/desktop/src/renderer/src/components/chat-history-search-bar.tsx': {
    count: 1,
    reason: 'busca de texto livre no histórico de chat — não é campo de configuração',
  },
  'apps/desktop/src/renderer/src/components/chat-session-bar.tsx': {
    count: 1,
    reason: 'renomear conversa no histórico — texto livre inline, não é campo de configuração',
  },
  'apps/desktop/src/renderer/src/components/ChatHistoryMessageBubble.tsx': {
    count: 1,
    reason: 'editar e reenviar uma mensagem do histórico — texto livre inline, não é campo de configuração',
  },
  'apps/desktop/src/renderer/src/components/app/chat-composer-subcomponents.tsx': {
    count: 1,
    reason: 'composer de chat — texto livre da conversa, não um campo de configuração',
  },
  'apps/desktop/src/renderer/src/components/agent-tasks/AgentTaskComposer.tsx': {
    count: 1,
    reason: 'composer do pedido ao agente — texto livre da conversa, não um campo de configuração',
  },
  'apps/desktop/src/renderer/src/components/dock/EdgeDock.tsx': {
    count: 1,
    reason: 'composer do chat compacto do dock de borda — texto livre da conversa, não um campo de configuração',
  },
  'apps/desktop/src/renderer/src/components/settings/BackupPanel.tsx': {
    count: 1,
    reason: 'seletor de arquivo .json para importar configurações — não é campo de configuração',
  },
  'apps/desktop/src/renderer/src/components/widgets/basic-controls.tsx': {
    count: 1,
    reason: 'DateTimeInput do catálogo A2UI — o design system não tem campo de data e hora',
  },
  'apps/desktop/src/renderer/src/components/widgets/desktop-chart.tsx': {
    count: 1,
    reason:
      'range invisível sobre a linha do gráfico, para ler ponto a ponto pelo teclado — não é campo de configuração',
  },
}

type Rule = { pattern: RegExp; message: string }

const RULES: Rule[] = [
  { pattern: /<select\b/g, message: 'elemento <select> cru — use GlassSelect de @mika/sdk-ui/settings' },
  {
    pattern: /<input\b/g,
    message: 'elemento <input> cru — use AuroraField (ou GlassSlider para range) de @mika/sdk-ui/settings',
  },
  {
    pattern: /<textarea\b/g,
    message: 'elemento <textarea> cru — use AuroraField (multiline) de @mika/sdk-ui/settings',
  },
  {
    pattern: /type=["']checkbox["']/g,
    message: 'input type="checkbox" cru — use GlassToggle de @mika/sdk-ui/settings',
  },
  { pattern: /type=["']range["']/g, message: 'input type="range" cru — use GlassSlider de @mika/sdk-ui/settings' },
  {
    pattern: /role=["']switch["']/g,
    message: 'role="switch" reimplementado à mão — use GlassToggle de @mika/sdk-ui/settings',
  },
]

const files = ROOTS.filter(exists).flatMap((root) => walk(root, inScope))

const violations: Violation[] = []

// Raiz declarada que sumiu do disco é escopo que desapareceu em silêncio: o piso de arquivos
// varridos não distingue uma raiz morta de uma árvore pequena. Falhe alto antes de confiar no verde.
for (const root of ROOTS) {
  if (exists(root)) continue
  violations.push({
    file: 'scripts/checks/ui-controls.mts',
    line: 1,
    message: `ROOTS declara "${root}", que não existe no disco — o escopo do gate sumiu em silêncio`,
  })
}

/**
 * Índice do `<` da tag que contém `index`, ou o próprio índice quando a regra casou fora de uma tag.
 * `<input type="checkbox">` casa com `/<input\b/` e `/type=["']checkbox["']/` em índices diferentes;
 * sem reduzir as duas à mesma tag, um único controle consumia duas unidades da ALLOWLIST.
 */
function controlStart(source: string, index: number): number {
  const tagStart = source.lastIndexOf('<', index)
  return tagStart > source.lastIndexOf('>', index) ? tagStart : index
}

for (const file of files) {
  const source = read(file)
  let allowance = ALLOWLIST[file]?.count ?? 0
  const counted = new Set<number>()
  for (const rule of RULES) {
    for (const match of source.matchAll(rule.pattern)) {
      const index = match.index ?? 0
      const control = controlStart(source, index)
      if (counted.has(control)) continue
      counted.add(control)
      if (allowance-- > 0) continue
      violations.push({ file, line: lineOf(source, index), message: rule.message })
    }
  }
}

// Piso de alcance: um filtro de raiz errado que passe a varrer zero arquivo não deve sair verde.
if (files.length < 100) {
  violations.push({
    file: 'scripts/checks/ui-controls.mts',
    line: 1,
    message: `varreu só ${files.length} arquivo(s) — piso de alcance quebrado, confira ROOTS/inScope antes de confiar no resultado`,
  })
}

report('check:ui-controls', violations, files.length)
