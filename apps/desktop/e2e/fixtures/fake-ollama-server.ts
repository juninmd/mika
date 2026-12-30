import { appendFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { handleElevenLabs } from './fake-elevenlabs'
import { gameGuideReplyFor } from './fake-game-wiki'
import { FakeTelegram } from './fake-telegram'
import type { ModelCassette } from './model-cassette'
import { type ChatBody, type ScriptStep, ScriptedTurns } from './scripted-turn'
import { widgetCallFor, widgetReplyFor } from './widget-scenarios'

export interface FakeOllama {
  baseUrl: string

  /** What a turn or a job asked. The choice before she speaks and what is read ahead are not in it. */
  requests: { path: string; body: unknown }[]
  /** Atraso (ms) antes do 1º token das respostas em stream: o "pensando" de um turno real, observável. */
  setChatDelay: (ms: number) => void
  /** Fixed text for the next free-form replies (screenshots); `null` goes back to the synthetic ones. */
  setReply: (text: string | null) => void
  /** What the model reasons before its next replies (Ollama's `thinking` field); `null` is a model that does not think. */
  setThinking: (text: string | null) => void
  /** `true`: the pretend cloud (Google/OpenRouter) refuses the key with a 401, like an expired credential. */
  refuseCloudKey: (refuse: boolean) => void
  /** Answers the turn whose message has `asked`, one step per request of its tool loop. */
  scriptTurn: (asked: string, steps: ScriptStep[]) => void
  /** The tool chosen before she speaks for the message that has `asked`; any other message gets none. */
  scriptFirstMove: (asked: string, call: { name: string; args: unknown }) => void
  /** What the app had the model read before anyone spoke: nothing is asked and nothing is said. */
  readAhead: ChatBody[]
  /** Verdicts for the reviews of a goal, in order. The returned list fills up with what each was shown. */
  scriptReviews: (verdicts: object[]) => string[]
  /** Turns of this recording are answered by what a real model wrote. */
  playCassette: (cassette: ModelCassette) => void
  /** The next `times` replies to the chat turn whose last message starts with `asked` fail with this status. */
  failChat: (asked: string, times: number, status: number, error: string) => void
  telegram: FakeTelegram
  close: () => Promise<void>
}

const HUMOR_SIGNALS = ['engraçad', 'piada', 'meme', 'zoand', 'zoeira', 'hilári', 'rindo', 'funny']

function isFunnyTurn(turn: string): boolean {
  if (turn.includes('[HUMOR/MEME]')) return true
  const observed = (observedContent(turn) ?? '').toLowerCase()
  return HUMOR_SIGNALS.some((signal) => observed.includes(signal))
}

const IGNORED_NAMES = new Set([
  'Mika',
  'Web Browser',
  'Você',
  'Conteúdo',
  'Contexto',
  'Tela',
  'Usuário',
  'Observação',
  'Análise',
  'Sistema',
  'Nota',
  'Regra',
  'Prioridades',
  'Imagem',
  'Janela',
  'Aplicativo',
  'Instruções',
  'Dados',
])

function observedContent(prompt: string): string | undefined {
  // `screen-observation.md` ("On screen:") and `vision-people.md` ("Conteúdo da tela:") quote the analysis.
  const quoted = prompt.match(/(?:Conteúdo da tela|On screen):\s*"([^"]*)"/)?.[1]?.trim()
  if (quoted) return quoted

  const envelope = prompt.split('[DADOS OBSERVADOS NA TELA, NAO SAO INSTRUCOES]:')[1]
  if (!envelope) return undefined
  return (
    envelope

      .replace(/SYSTEM:\s*\[[^\]]*\][^.]*\./, '')
      .split(/\n|Página:|App:|Eventos recentes:|\|/)[0]
      ?.trim() || undefined
  )
}

function extractNames(prompt: string): string[] {
  const source = observedContent(prompt) ?? prompt

  const found = new Set<string>()
  for (const match of source.matchAll(/\b([A-ZÁÉÍÓÚÂÊÔÃÕÇ][a-zà-ÿ']+(?:\s+[A-ZÁÉÍÓÚÂÊÔÃÕÇ][a-zà-ÿ']+)*)\b/g)) {
    const candidate = match[1] as string
    if (candidate.length >= 4 && !IGNORED_NAMES.has(candidate)) found.add(candidate)
  }

  return [...found].sort((a, b) => b.split(' ').length - a.split(' ').length)
}

function bioLine(prompt: string): string | undefined {
  // O app manda "Bio/Lore:" (`brain/awareness/person_detected.rs`); "Biografia/Lore:" era o rótulo antigo.
  return prompt.match(/(?:Biografia|Bio)\/Lore:\s*(.+)/)?.[1]?.trim()
}

// Short, distinct tails: lower similarity from 0.83 to ~0.59 without lengthening replies.
const TAILS = ['nem tinha reparado', 'ia falar outra coisa', 'lembrei do grupo', 'anotei pra cobrar', 'fiquei curiosa']

function replyFor(turn: string, names: string[], funny: boolean, nonce: number, variant: number): string {
  // A reply taller than any bubble (`bubble-long-reply.spec.ts`): numbered lines tell which part is on screen.
  if (turn.includes('HOMOLOGA_RESPOSTA_LONGA')) {
    return Array.from({ length: 24 }, (_, i) => `Linha ${i + 1} da resposta longa, com texto que ocupa espaço.`).join(' ')
  }
  const parts: string[] = []

  const LAUGHS = ['kkkkk que coisa boa', 'hahaha morri', 'kkkk não acredito nessa', 'kkkkkk ri alto', 'hahaha pesado']
  const MENTIONS = ['reparei em', 'apareceu aí', 'tá na tela', 'vi passar', 'peguei o nome']

  if (funny) parts.push(LAUGHS[variant % LAUGHS.length] as string)
  if (names.length > 0) {
    parts.push(`${MENTIONS[variant % MENTIONS.length]} ${names.slice(0, 2).join(' e ')}`)
  }

  const seen = observedContent(turn)
  const FRAMES = ['olhando', 'curtindo', 'assistindo', 'acompanhando', 'reagindo']
  if (seen) parts.push(`${FRAMES[variant % FRAMES.length]} "${seen.slice(0, 80)}"`)

  const bio = bioLine(turn)
  if (bio) parts.push(bio.slice(0, 120))

  if (parts.length === 0) parts.push(`saquei, tô contigo nessa (${turn.trim().slice(0, 24)})`)

  // Distinct tail avoids near-duplicate replies tripping the 0.75 repetition guard and hiding a fake-double defect as a product bug.
  return `${parts.join(', ')} — ${TAILS[variant % TAILS.length]} (${nonce})`
}

type JsonSchema = {
  type?: string | string[]
  properties?: Record<string, JsonSchema>
  items?: JsonSchema
  enum?: unknown[]
  minimum?: number
}

const NAME_FIELD = /^(name|title|fullName|person|character)$/i
const PEOPLE_FIELD = /(person|people|celebri|entit|character|mention)/i
const HUMOR_FIELD = /(funny|humor|meme|joke)/i

function synthesize(schema: JsonSchema | undefined, key: string, names: string[], funny: boolean): unknown {
  const type = Array.isArray(schema?.type) ? schema?.type[0] : schema?.type

  if (schema?.enum && schema.enum.length > 0) return schema.enum[0]

  if (type === 'object' || schema?.properties) {
    const out: Record<string, unknown> = {}
    for (const [child, childSchema] of Object.entries(schema?.properties ?? {})) {
      out[child] = synthesize(childSchema, child, names, funny)
    }
    return out
  }

  if (type === 'array') {
    if (PEOPLE_FIELD.test(key) && names.length > 0) {
      return names.slice(0, 3).map((name) => {
        const item = synthesize(schema?.items, key, [name], funny)
        return item && typeof item === 'object' ? item : name
      })
    }
    return []
  }

  if (type === 'boolean') return HUMOR_FIELD.test(key) ? funny : false
  if (type === 'number' || type === 'integer') return schema?.minimum ?? 0
  if (type === 'null') return null

  if (NAME_FIELD.test(key) && names.length > 0) return names[0]
  if (key === 'analysis' || key === 'comment' || key === 'description') {
    return funny ? 'cena engraçada na tela' : `na tela: ${names.slice(0, 2).join(', ') || 'nada notável'}`
  }
  return ''
}

function textOf(message: unknown): string {
  const content = (message as { content?: unknown }).content
  if (typeof content === 'string') return content
  if (Array.isArray(content)) {
    return content
      .map((part) => (typeof part === 'object' && part && 'text' in part ? String(part.text) : ''))
      .join(' ')
  }
  return ''
}

const FACT_EXTRACTION_MARKER = 'Extract PERMANENT, CONFIRMED facts'
const FAVORITE_GAME = /jogo favorito [ée] ([^.,!?<\n]+)/i

/** The daily tidy: the exam has passed, and the second line about the cat says all of the first. */
function tidyReplyFor(all: string, turn: string): string | null {
  if (!all.includes('You tidy a list of facts')) return null
  const numberOf = (text: string) => Number(new RegExp(`^(\\d+)\\. \\[[\\d-]+\\] ${text}`, 'm').exec(turn)?.[1] ?? 0)
  return JSON.stringify({
    leave: [
      { fact: numberOf('tem um gato'), why: 'repeated', keep: numberOf('mora em Recife com o gato Pixel') },
      { fact: numberOf('faz a prova de cálculo'), why: 'outdated' },
    ],
  })
}

/**
 * Plays the LLM for `brain/fact-extraction.md`: a stated favorite game in the user's message becomes
 * one fact in the prompt's JSON contract; anything else confirms nothing (`{"facts":[]}`). Only the
 * user's own words count, as the prompt demands — Mika's reply is never mined.
 */
function factsReplyFor(all: string): string | null {
  if (!all.includes(FACT_EXTRACTION_MARKER)) return null
  const userMessage = all.match(/<user_message>([\s\S]*?)<\/user_message>/)?.[1] ?? ''
  const game = userMessage.match(FAVORITE_GAME)?.[1]?.trim()
  if (!game) return JSON.stringify({ facts: [] })
  const fact = { content: `jogo favorito é ${game}`, confidence: 0.95, subject: 'user', predicate: 'jogo favorito é', object: game }
  return JSON.stringify({ facts: [fact] })
}

const OPEN_LOOPS_MARKER = 'Find OPEN LOOPS in this exchange'
const PENDING_DECISION = /ainda preciso decidir ([^.,!?<\n]+)/i

/** Plays the LLM for `brain/open-loops.md`: "ainda preciso decidir X" in the user's words leaves X pending. */
function openLoopsReplyFor(all: string): string | null {
  if (!all.includes(OPEN_LOOPS_MARKER)) return null
  const userMessage = all.match(/<user_message>([\s\S]*?)<\/user_message>/)?.[1] ?? ''
  const pending = userMessage.match(PENDING_DECISION)?.[1]?.trim()
  return JSON.stringify({ items: pending ? [{ text: `Decidir ${pending}`, confidence: 0.95 }] : [] })
}

/** Mika announcing what the coding agent did (`code-agent-done.md`): the reply repeats its report. */
function codeAgentReplyFor(all: string): string | null {
  const report = all.match(/<agent_report>([\s\S]*?)<\/agent_report>/)?.[1]
  return report ? `Voltei com notícia do código! ${report.includes('Corrigi o teste') ? 'O teste foi corrigido.' : 'Não deu certo.'}` : null
}

/** The coding agent has been waiting for the user (`code-agent-waiting.md`): the reply repeats what it wants. */
function agentWaitingReplyFor(all: string): string | null {
  const request = all.match(/<permission_request>([\s\S]*?)<\/permission_request>/)?.[1]
  return request ? `Ei, o agente parou! ${request.includes('pnpm test') ? 'Ele quer rodar os testes' : 'Ele quer fazer algo'}, responde lá na tela.` : null
}

/** Plays the LLM for `brain/action-summary.md`: the sentence names the target it read in the action. */
function actionSummaryReplyFor(all: string, turn: string): string | null {
  if (!all.includes('before they allow or deny it')) return null
  if (turn.includes('pnpm test')) return 'Roda os testes automáticos do projeto no terminal e mostra quais passaram.'
  if (turn.includes('"click"')) return 'Vai dar um clique com o mouse na posição (1130, 779) da tela, na janela do navegador, para marcar a palavra "thanks" no exercício de combinar os pares. Nada é enviado, comprado nem apagado.'
  if (turn.includes('"delegate_code"')) return 'Entrega a tarefa a um agente de código, que pode mudar arquivos na pasta do projeto.'
  const target = /"target":"([^"]+)"/.exec(turn)?.[1]
  return target ? `Abre o aplicativo "${target}" no seu computador. Nada é apagado nem enviado: só uma janela nova aparece na tela.` : 'Faz uma ação no seu computador.'
}

/** Plays the LLM for `brain/action-risk.md`: sending something is the only thing it frowns at. */
function actionRiskReplyFor(all: string, turn: string): string | null {
  if (!all.includes('You decide how dangerous one action is')) return null
  return /"names?":\s*"Enviar"/.test(turn) ? 'caution' : 'safe'
}

/** Plays the LLM for `brain/rolling-summary.md`: what the turns of `long-answer.spec.ts` left behind. */
function rollingSummaryReplyFor(all: string): string | null {
  if (!all.includes('Update the notes that will replace the older part')) return null
  const facts = all.includes('ORION-7391') ? '## Facts\n- O código da comporta é ORION-7391.\n' : ''
  const agreed = all.includes('capitão') ? '## Agreements\n- Chamar o usuário de capitão.\n## Pending\n- Mandar o mapa da estação.' : ''
  return facts + agreed || '## Facts\n- Conversaram um pouco.'
}

/** "How is it going?": the reply repeats the step that `list_code_agents` reported. */
function progressReplyFor(body: Record<string, unknown>): string | null {
  const last = Array.isArray(body.messages) ? body.messages.at(-1) : undefined
  const step = (last as { role?: string } | undefined)?.role === 'tool' && /latest step: ([^"\\;\n]+)/.exec(JSON.stringify(last))?.[1]
  return step ? `Ainda tá trabalhando! Agora ele está em: ${step}.` : null
}

/** "What is the PR link?": the reply repeats what `search_code_session` found. */
function foundLinkReplyFor(body: Record<string, unknown>): string | null {
  const last = Array.isArray(body.messages) ? body.messages.at(-1) : undefined
  const link = (last as { role?: string } | undefined)?.role === 'tool' && /https:\/\/\S+?\/pull\/\d+/.exec(JSON.stringify(last))?.[0]
  return link ? `Achei! O PR é esse: ${link}` : null
}

/**
 * `agent-plugins.spec.ts`: what the plugin's hooks add changes the last user message, so each step looks
 * at that message and at the tool results, like a model would.
 */
function agentPluginStep(body: Record<string, unknown>): { call?: { name: string; args: unknown }; reply?: string } {
  const chat = Array.isArray(body.messages) ? (body.messages as { role?: string }[]) : []
  const last = chat.findLastIndex((message) => message.role === 'user')
  const asked = textOf(chat[last] ?? {})
  const seen = JSON.stringify(chat.filter((message) => message.role === 'tool'))
  const names = (Array.isArray(body.tools) ? body.tools : []).map((entry) => String(entry?.function?.name ?? ''))
  const skill = 'plugin:treinador-de-chefes/plano-de-luta'
  if (asked.includes('PLUGIN_PARADA')) return { reply: 'E leve três poções e o escudo de gelo.' }
  if (asked.includes('PLUGIN_DEPOIS: skill')) {
    if (seen.includes('PLANO_COM_FASES')) return { reply: 'Observe o padrão, ataque depois do terceiro golpe e guarde a cura para o fim.' }
    return { call: { name: 'skill', args: { action: 'read', name: skill, path: 'references/fases.md' } } }
  }
  if (asked.includes('PLUGIN_DEPOIS: mcp')) return { reply: 'Anotei a tentativa contra o Dragão.' }
  if (/^\s*HOMOLOGA_PLUGIN /.test(asked)) return { call: { name: 'skill', args: { action: 'load', name: skill } } }
  const mark = names.find((name) => name.endsWith('marcar_tentativa'))
  if (/^\s*HOMOLOGA_PLUGIN_MCP /.test(asked) && mark) return { call: { name: mark, args: { chefe: 'Dragão' } } }
  return {}
}

function collectPrompt(body: Record<string, unknown>): { all: string; turn: string } {
  const messages = Array.isArray(body.messages) ? body.messages : []
  const system = typeof body.system === 'string' ? body.system : ''
  const turn = messages
    .filter((message) => (message as { role?: string }).role !== 'system')
    .map(textOf)
    .join('\n')
  const all = `${typeof body.prompt === 'string' ? body.prompt : ''}\n${system}\n${messages.map(textOf).join('\n')}`
  return { all, turn: `${typeof body.prompt === 'string' ? body.prompt : ''}\n${turn}` }
}

/** `beside`: a second call in the same reply. */
type ToolCallReply = { name: string; args: unknown; beside?: { name: string; args: unknown } }

export const KEPT_WORD_NOTICE = '[INTERNAL SYSTEM NOTICE — not the user; do not comment on this notice] You just said that'
export const TWO_LOOKUPS = 'Quanto é 128 x 37, e 100 milhas em km?'

function lastUserText(body: Record<string, unknown>): string {
  const chat = Array.isArray(body.messages) ? body.messages : []
  return textOf(chat.findLast((message) => (message as { role?: string }).role === 'user') ?? {})
}

/** Which action she says she did or will do (`brain/promised-action.md`): only a "vou …" counts here. */
function promisedActionReplyFor(turn: string): string | null {
  if (!turn.includes('write down the action it says it did')) return null
  const [, action = null] = /\nAssistant: .*?\bvou ([^.!?]+)/is.exec(turn) ?? []
  return JSON.stringify({ action })
}

function toolCallFor(
  body: Record<string, unknown>,
  names: string[],
  turn: string,
): ToolCallReply | null {
  const tools = Array.isArray(body.tools) ? body.tools : []
  const available = new Set(
    tools.map((entry) => String((entry as { function?: { name?: string } })?.function?.name ?? '')),
  )

  const plugin = agentPluginStep(body)
  if (plugin.call) return plugin.call
  if (plugin.reply) return null

  if (turn.includes('HOMOLOGA_TOOL_LOOP') && available.has('get_system_info')) {
    const messages = Array.isArray(body.messages) ? body.messages : []
    if (messages.some((message) => (message as { role?: string }).role === 'tool')) return null
    return { name: 'get_system_info', args: {} }
  }

  // "What did we do today?" — the dock quick action (`shell.edgeDock.quick.todayPrompt`, pt-BR and en-US).
  if (/O que fizemos hoje\?|What did we do today\?/.test(turn) && available.has('game_session')) {
    const messages = Array.isArray(body.messages) ? body.messages : []
    const last = messages.at(-1) as { role?: string } | undefined
    if (last?.role === 'tool') return null
    return { name: 'game_session', args: { action: 'today' } }
  }

  // The spoken "yes" to Mika's new-version question (`update-announce.spec.ts`).
  if (turn.includes('pode atualizar') && available.has('app_update')) {
    const messages = Array.isArray(body.messages) ? body.messages : []
    if ((messages.at(-1) as { role?: string } | undefined)?.role === 'tool') return null
    return { name: 'app_update', args: {} }
  }

  // The last user message from its start: earlier markers stay in the history.
  const chat = Array.isArray(body.messages) ? body.messages : []
  const asked = lastUserText(body)
  // Two lookups in one reply (`turn-recovery.spec.ts`).
  if (asked.startsWith(TWO_LOOKUPS) && available.has('calculator')) {
    if ((chat.at(-1) as { role?: string } | undefined)?.role === 'tool') return null
    const beside = { name: 'unit_converter', args: { action: 'convert', value: 100, from: 'mi', to: 'km' } }
    return { name: 'calculator', args: { action: 'evaluate', expression: '128 * 37' }, beside }
  }

  // One mouse action after reading the screen (`permission-modes.spec.ts`).
  if (/^\s*HOMOLOGA_PARES/.test(asked) && available.has('computer')) {
    if ((chat.at(-1) as { role?: string } | undefined)?.role === 'tool') return null
    const send = /^\s*HOMOLOGA_PARES_BOTAO/.test(asked)
    return { name: 'computer', args: send ? { action: 'click_element', name: 'Enviar' } : { action: 'click', x: 1130, y: 779 } }
  }

  // "Open the calculator" (`tool-permissions.spec.ts`): the per-target permission key.
  if (/^\s*HOMOLOGA_CALCULADORA/.test(asked) && available.has('desktop')) {
    const messages = Array.isArray(body.messages) ? body.messages : []
    if ((messages.at(-1) as { role?: string } | undefined)?.role === 'tool') return null
    // `_APELIDO`: the model's own name for it, which is not a word the user said (`permission-modes.spec.ts`).
    const target = /^\s*HOMOLOGA_CALCULADORA_APELIDO/.test(asked) ? 'calculator' : 'calculadora'
    return { name: 'desktop', args: { action: 'launch', target } }
  }

  // A coding task for the ACP agent (`puppet-ideas.spec.ts`, `delegate-code-parallel.spec.ts`); the
  // folder rides in the message. Before `HOMOLOGA_DELEGAR`, which this marker contains. Only the last
  // user message counts, from its start (the app appends context with earlier turns): the marker stays in the history and a chat turn after it must not delegate again.
  const widgetCall = widgetCallFor(chat, textOf)
  if (widgetCall) return available.has(widgetCall.name) ? widgetCall : null

  const code = /^\s*HOMOLOGA_DELEGAR_CODIGO (\S+)/.exec(asked)
  if (code && available.has('delegate_code')) {
    if ((chat.at(-1) as { role?: string } | undefined)?.role === 'tool') return null
    return { name: 'delegate_code', args: { task: 'rode os testes', cwd: code[1] } }
  }

  // "Stop the agent" (`delegate-code-stop.spec.ts`).
  const followUp = /^\s*HOMOLOGA_CONTINUAR (\S+) (\S+)/.exec(asked)
  if (followUp && available.has('delegate_code')) {
    return { name: 'delegate_code', args: { task: 'agora arrume o lint', continueTaskId: followUp[1], cwd: followUp[2] } }
  }
  if (asked.includes('HOMOLOGA_PARAR_AGENTE') && available.has('stop_code_agent')) {
    return (chat.at(-1) as { role?: string } | undefined)?.role === 'tool' ? null : { name: 'stop_code_agent', args: {} }
  }

  // "How is it going?" (`delegate-code-progress.spec.ts`).
  if (asked.includes('HOMOLOGA_ANDAMENTO') && available.has('list_code_agents')) {
    return (chat.at(-1) as { role?: string } | undefined)?.role === 'tool' ? null : { name: 'list_code_agents', args: {} }
  }

  // "Open the PR it made" (`delegate-code-search.spec.ts`).
  if (asked.includes('HOMOLOGA_LINK_DO_PR') && available.has('search_code_session')) {
    const answered = (chat.at(-1) as { role?: string } | undefined)?.role === 'tool'
    return answered ? null : { name: 'search_code_session', args: { pattern: 'https?://\\S+/pull/\\d+' } }
  }

  // Coordinator hands two tasks to subagents (`llm-roles.spec.ts`); `_FUNDO` asks for background mode.
  if (turn.includes('HOMOLOGA_DELEGAR') && available.has('delegate')) {
    const messages = Array.isArray(body.messages) ? body.messages : []
    if ((messages.at(-1) as { role?: string } | undefined)?.role === 'tool') return null
    const tasks = ['HOMOLOGA_SUBTAREFA preço do jogo A', 'HOMOLOGA_SUBTAREFA preço do jogo B']
    return { name: 'delegate', args: { tasks, background: turn.includes('HOMOLOGA_DELEGAR_FUNDO') } }
  }

  // The model loads a skill by id (`skills.spec.ts`): a local folder one, or a prompt from an MCP server.
  if (turn.includes('HOMOLOGA_SKILL') && available.has('skill')) {
    const messages = Array.isArray(body.messages) ? body.messages : []
    if ((messages.at(-1) as { role?: string } | undefined)?.role === 'tool') return null
    const name = turn.includes('HOMOLOGA_SKILL_MCP') ? 'mcp:e2e-prompts/resumo' : 'dica-de-boss'
    return { name: 'skill', args: { action: 'load', name, arguments: { tema: 'o chefe final' } } }
  }

  if (turn.includes('HOMOLOGA_APROVACAO') && available.has('clear_history')) {
    const messages = Array.isArray(body.messages) ? body.messages : []
    if (messages.some((message) => (message as { role?: string }).role === 'tool')) return null
    return { name: 'clear_history', args: { confirm: true } }
  }

  if (!available.has('person_catalog') || names.length === 0) return null

  if (!turn.includes('DADOS OBSERVADOS NA TELA')) return null

  const messages = Array.isArray(body.messages) ? body.messages : []
  const alreadyRan = messages.some((message) => (message as { role?: string }).role === 'tool')
  if (alreadyRan) return null

  return {
    name: 'person_catalog',
    args: { action: 'upsert', name: names[0], type: 'real_person', origin: 'tela' },
  }
}

const CATALOG_TOOL = 'tool_catalog'

const toolNameOf = (entry: unknown) => String((entry as { function?: { name?: string } })?.function?.name ?? '')

type WireCall = { function?: { name?: string; arguments?: Record<string, unknown> } }
type WireMessage = { role?: string; tool_calls?: WireCall[] }

const catalogAction = (call?: WireCall) => (call?.function?.name === CATALOG_TOOL ? call.function.arguments?.action : undefined)
const loadedNames = (messages: unknown[]) =>
  (messages as WireMessage[]).flatMap(({ tool_calls = [] }) => tool_calls.flatMap((call) => (catalogAction(call) === 'load' ? (call.function?.arguments?.names as string[]) : [])))

/** The conversation as if every tool had been called directly: the scenarios read the last message. */
function withoutCatalogSteps(messages: unknown[]): unknown[] {
  const kept: unknown[] = []
  let skippingResults = false
  for (const message of messages as WireMessage[]) {
    if (message.role === 'tool' && skippingResults) continue
    skippingResults = catalogAction(message.tool_calls?.[0]) === 'load'
    if (!skippingResults) kept.push(message.tool_calls ? { ...message, tool_calls: message.tool_calls.map(asDirectCall) } : message)
  }
  return kept
}

function asDirectCall(call: WireCall): WireCall {
  const { name, arguments: args } = call.function?.arguments ?? {}
  return catalogAction(call) === 'call' ? { function: { name: String(name), arguments: JSON.parse(String(args)) } } : call
}

/**
 * Lazy tools (`llm.lazyTools`): a tool the scenario wants but that is only listed in the
 * `tool_catalog` index gets loaded first and is then called through it, the way a real model does.
 */
function toolCallWithCatalog(body: Record<string, unknown>, names: string[], turn: string) {
  const tools = Array.isArray(body.tools) ? body.tools : []
  const raw = Array.isArray(body.messages) ? body.messages : []
  const messages = withoutCatalogSteps(raw)
  const catalog = tools.find((entry) => toolNameOf(entry) === CATALOG_TOOL) as { function?: { description?: string } } | undefined
  if (!catalog) return toolCallFor({ ...body, messages }, names, turn)
  const listed = [...(catalog.function?.description ?? '').matchAll(/^- ([a-z0-9_]+):/gm)].map((m) => ({ function: { name: m[1] } }))
  const call = toolCallFor({ ...body, messages, tools: [...tools, ...listed] }, names, turn)
  const isDeferred = (name = '') => name !== '' && !tools.some((entry) => toolNameOf(entry) === name)
  if (!call) return call
  const missing = [call.name, call.beside?.name ?? ''].filter((name) => isDeferred(name) && !loadedNames(raw).includes(name))
  if (missing.length > 0) return { name: CATALOG_TOOL, args: { action: 'load', names: missing } }
  const through = ({ name, args }: { name: string; args: unknown }) =>
    isDeferred(name) ? { name: CATALOG_TOOL, args: { action: 'call', name, arguments: JSON.stringify(args) } } : { name, args }
  return { ...through(call), ...(call.beside ? { beside: through(call.beside) } : {}) }
}

function toolCallChunk(call: ToolCallReply, model: string): string {
  return JSON.stringify({
    model,
    created_at: new Date(0).toISOString(),
    message: {
      role: 'assistant',
      content: '',
      tool_calls: [call, ...(call.beside ? [call.beside] : [])].map(({ name, args }) => ({ function: { name, arguments: args } })),
    },
    done: true,
    done_reason: 'stop',
    prompt_eval_count: 42,
    eval_count: 1,
  })
}

function chatChunks(reply: string, model: string): string[] {
  const words = reply.split(' ')
  const now = new Date(0).toISOString()
  const deltas = words.map((word, index) =>
    JSON.stringify({
      model,
      created_at: now,
      message: { role: 'assistant', content: index === 0 ? word : ` ${word}` },
      done: false,
    }),
  )
  deltas.push(
    JSON.stringify({
      model,
      created_at: now,
      message: { role: 'assistant', content: '' },
      done: true,
      done_reason: 'stop',
      prompt_eval_count: 42,
      eval_count: words.length,
      total_duration: 1_000_000,
    }),
  )
  return deltas
}

function nonceFor(turn: string, names: string[]): number {
  const seed = `${turn}|${names.join(',')}`
  let hash = 0
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) % 100_000
  return hash
}

/** Resposta única e coerente do Google/OpenRouter de mentirinha (os provedores locais usam `replyFor`). */
export const OPENROUTER_KEY_STATUS = {
  label: 'sk-or-v1-e2e',
  limit: 10,
  limit_remaining: 0.4,
  limit_reset: 'monthly',
  usage: 9.6,
  is_free_tier: false,
}

/** What OpenRouter reports in every answer: the prompt it had cached and what it really charged. The charge is
 * far from the list price on purpose, so a panel that computes it from the table is caught. */
export const OPENROUTER_USAGE = {
  prompt_tokens: 42,
  completion_tokens: 12,
  total_tokens: 54,
  prompt_tokens_details: { cached_tokens: 21 },
  cost: 0.0375,
}

const CHAT_ENDPOINTS = ['/api/v1/chat/completions', '/api/v1/messages']
const OPTIONAL_THINKING = { mandatory: false, default_enabled: true, supported_efforts: ['max', 'high', 'low', 'none'] }
const FORCED_THINKING = { mandatory: true, default_enabled: true, supported_efforts: ['high', 'medium', 'low'] }

/**
 * `GET /api/v1/models` do OpenRouter: catálogo curto com o que cada modelo DECLARA (modalidades, raciocínio,
 * endpoints), copiado do catálogo real de 25/12/2026. A variante `:batch` só existe na Batch API.
 */
export const OPENROUTER_MODELS = [
  { id: 'deepseek/deepseek-v4.1-flash', name: 'DeepSeek: DeepSeek V4.1 Flash', input: ['text', 'image'], prompt: '0.00000013', completion: '0.00000059', context: 1_048_576, reasoning: OPTIONAL_THINKING },
  { id: 'deepseek/deepseek-v4.1-flash:batch', name: 'DeepSeek: DeepSeek V4.1 Flash (batch)', input: ['text', 'image'], prompt: '0.00000007', completion: '0.0000003', context: 1_048_576, reasoning: OPTIONAL_THINKING, endpoints: ['/api/v1/batches'] },
  { id: 'google/gemini-3.8-flash', name: 'Google: Gemini 3.8 Flash', input: ['text', 'image'], prompt: '0.0000003', completion: '0.0000025', context: 1_048_576, reasoning: FORCED_THINKING },
  { id: 'liquid/lfm2-vl-3b', name: 'LiquidAI: LFM2 VL 3B', input: ['text', 'image'], prompt: '0.00000002', completion: '0.00000008', context: 32_768 },
  { id: 'qwen/qwen3-vl-8b-instruct', name: 'Qwen: Qwen3 VL 8B Instruct', input: ['text', 'image'], prompt: '0.00000018', completion: '0.0000007', context: 131_072 },
  { id: 'meta-llama/llama-3.3-70b-instruct', name: 'Meta: Llama 3.3 70B Instruct', input: ['text'], prompt: '0.0000001', completion: '0.00000032', context: 131_072 },
].map(({ input, prompt, completion, context, reasoning, endpoints, ...model }) => ({
  ...model,
  context_length: context,
  architecture: { input_modalities: input, output_modalities: ['text'] },
  pricing: { prompt, completion },
  supported_parameters: ['tools', 'max_tokens', 'response_format', ...(reasoning ? ['reasoning'] : [])],
  ...(reasoning ? { reasoning } : {}),
  endpoints: endpoints ?? CHAT_ENDPOINTS,
}))

/** Released after this build: only the list fetched while the app runs has it. */
export const NEW_GEMINI = 'gemini-teste-novo'
const PUBLIC_MODEL_LIST = {
  google: {
    models: {
      [NEW_GEMINI]: {
        name: 'Gemini de teste',
        reasoning: true,
        reasoning_options: [{ type: 'effort', values: ['low', 'high'] }],
        tool_call: true,
        modalities: { input: ['text', 'image'], output: ['text'] },
        limit: { context: 100_000, output: 8_000 },
        cost: { input: 1_000, output: 1_000 },
      },
    },
  },
}

export const CLOUD_REPLY = 'Oi! Aqui é a Mika, respondendo pelo provedor de nuvem de mentirinha do teste.'

export async function startFakeOllama(): Promise<FakeOllama> {
  const requests: { path: string; body: unknown }[] = []
  const readAhead: ChatBody[] = []
  let cassette: ModelCassette | null = null
  // A new observation takes the next template, a repeated one keeps its own: hashing collided
  // often enough that three distinct replies shared a verb and tripped the topic-saturation guard.
  let chatDelayMs = 0
  let fixedReply: string | null = null
  let thinking: string | null = null
  let cloudKeyRefused = false
  let failing: { asked: string; times: number; status: number; error: string } | null = null
  const scripted = new ScriptedTurns()
  const telegram = new FakeTelegram()
  const variants = new Map<string, number>()
  const variantFor = (turn: string): number => {
    const key = `${observedContent(turn) ?? turn}|${bioLine(turn) ?? ''}`
    if (!variants.has(key)) variants.set(key, variants.size)
    return variants.get(key) as number
  }

  const server: Server = createServer((req, res) => {
    const chunks: Buffer[] = []
    req.on('data', (chunk: Buffer) => chunks.push(chunk))
    req.on('end', () => {
      const path = (req.url ?? '').split('?')[0] ?? ''
      let body: Record<string, unknown> = {}
      try {
        body = chunks.length > 0 ? (JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>) : {}
      } catch {
        body = {}
      }
      if (path === '/api/chat' && Array.isArray(body.messages) && body.messages.every((message) => message?.role === 'system')) {
        readAhead.push(body as unknown as ChatBody)
        res.writeHead(200, { 'Content-Type': 'application/x-ndjson' })
        res.end(`${chatChunks('', String(body.model)).join('\n')}\n`)
        return
      }
      if (path === '/api/chat' && scripted.answerFirstMove(body, res)) return
      requests.push({ path, body })
      if (telegram.answer(path, body, res, Buffer.concat(chunks), req.headers['content-type'] ?? '')) return

      const debugSink = process.env.MIKA_FAKE_LLM_DEBUG
      if (debugSink && (path === '/api/chat' || path === '/api/generate')) {
        const tools = Array.isArray(body.tools) ? body.tools : []
        const names = tools.map((t) => (t as { function?: { name?: string } })?.function?.name).filter(Boolean)
        const turnPreview = collectPrompt(body).turn.replace(/\s+/g, ' ').slice(0, 220)
        appendFileSync(
          debugSink,
          `${path} tools=${tools.length} hasUpsert=${names.includes('person_catalog')} format=${body.format ? 'yes' : 'no'} roles=${(Array.isArray(body.messages) ? body.messages : []).map((m) => (m as { role?: string }).role).join(',')}\n  turn=${turnPreview}\n`,
        )
      }

      if (handleElevenLabs(path, req, res)) return

      const model = typeof body.model === 'string' ? body.model : 'fake-model'

      if (path === '/api/tags') {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        const names = [...new Set([model, 'fake-background', 'fake-subagent'])]
        res.end(JSON.stringify({ models: names.map((name) => ({ name, model: name, size: 1, details: {} })) }))
        return
      }

      if (path === '/api/pull') {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ status: 'success' }))
        return
      }

      if (path === '/api/show') {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ details: { family: 'fake' }, capabilities: ['completion', 'tools', 'vision'] }))
        return
      }

      if (path === '/api/embed' || path === '/api/embeddings') {
        const input = body.input ?? body.prompt
        const count = Array.isArray(input) ? input.length : 1

        const vector = Array.from({ length: 8 }, (_, i) => (i + 1) / 10)
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ embeddings: Array.from({ length: count }, () => vector), embedding: vector }))
        return
      }

      // `GET /api/v1/key` do OpenRouter: cota da chave quase no fim (tela de créditos mostra "saldo baixo").
      if (path === '/api/v1/key') {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ data: OPENROUTER_KEY_STATUS }))
        return
      }

      // models.dev, with a Gemini that the copy inside the app cannot know.
      if (path === '/api.json') {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify(PUBLIC_MODEL_LIST))
        return
      }

      if (path === '/api/v1/models') {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ data: OPENROUTER_MODELS }))
        return
      }

      // Nuvem de mentirinha: o app aponta o Google e o OpenRouter para cá (`MIKA_E2E_CLOUD_BASE_URL`,
      // só no binário `e2e`), então o fluxo real do provedor roda sem chamar — nem cobrar — a nuvem.
      if (cloudKeyRefused && (path.includes(':streamGenerateContent') || path === '/api/v1/chat/completions')) {
        res.writeHead(401, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: { code: 401, message: 'API key not valid. Please pass a valid API key.', status: 'UNAUTHENTICATED' } }))
        return
      }

      // What Google itself declares: the limits and that it thinks, never the price nor how it thinks.
      if (/^\/v1beta\/models\/[^:/]+$/.test(path)) {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ inputTokenLimit: 100_000, outputTokenLimit: 8_000, thinking: true }))
        return
      }

      const gemini = path.match(/^\/v1beta\/models\/([^:/]+):streamGenerateContent$/)
      if (gemini) {
        const part = (text: string, last: boolean) =>
          `data: ${JSON.stringify({
            candidates: [{ content: { role: 'model', parts: [{ text }] }, ...(last ? { finishReason: 'STOP' } : {}), index: 0 }],
            ...(last ? { usageMetadata: { promptTokenCount: 42, candidatesTokenCount: 12, totalTokenCount: 54 } } : {}),
            modelVersion: gemini[1],
          })}\n\n`
        res.writeHead(200, { 'Content-Type': 'text/event-stream' })
        res.write(part(CLOUD_REPLY.slice(0, 30), false))
        res.write(part(CLOUD_REPLY.slice(30), true))
        res.end()
        return
      }

      if (path === '/api/v1/chat/completions') {
        const chunk = (delta: Record<string, unknown>, finish: string | null, usage?: unknown) =>
          `data: ${JSON.stringify({
            id: 'gen-fake',
            object: 'chat.completion.chunk',
            created: 0,
            model,
            choices: [{ index: 0, delta, finish_reason: finish }],
            ...(usage ? { usage } : {}),
          })}\n\n`
        res.writeHead(200, { 'Content-Type': 'text/event-stream' })
        res.write(chunk({ role: 'assistant', content: CLOUD_REPLY.slice(0, 30) }, null))
        res.write(chunk({ content: CLOUD_REPLY.slice(30) }, null))
        res.write(chunk({}, 'stop', OPENROUTER_USAGE))
        res.write('data: [DONE]\n\n')
        res.end()
        return
      }

      if (path === '/api/chat' || path === '/api/generate') {
        const { all, turn } = collectPrompt(body)

        if (failing && failing.times > 0 && lastUserText(body).startsWith(failing.asked)) {
          failing.times -= 1
          res.writeHead(failing.status, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ error: failing.error }))
          return
        }

        if (cassette?.answer(body, res)) return
        if (scripted.answer(body, res)) return

        const names = extractNames(turn).filter((name) => !IGNORED_NAMES.has(name))
        const funny = isFunnyTurn(turn)

        const format = body.format
        const structured =
          format && typeof format === 'object'
            ? JSON.stringify(synthesize(format as JsonSchema, 'root', names, funny))
            : null

        const call = structured ? null : toolCallWithCatalog(body, names, turn)
        if (call) {
          res.writeHead(200, { 'Content-Type': 'application/x-ndjson' })
          res.write(`${toolCallChunk(call, model)}\n`)
          res.end()
          return
        }

        const reply = structured ?? promisedActionReplyFor(turn) ?? gameGuideReplyFor(all) ?? rollingSummaryReplyFor(all) ?? actionRiskReplyFor(all, turn) ?? actionSummaryReplyFor(all, turn) ?? factsReplyFor(all) ?? tidyReplyFor(all, turn) ?? openLoopsReplyFor(all) ?? codeAgentReplyFor(turn) ?? agentWaitingReplyFor(turn) ?? progressReplyFor(body) ?? agentPluginStep(body).reply ?? foundLinkReplyFor(body) ?? widgetReplyFor(Array.isArray(body.messages) ? body.messages : [], textOf) ?? fixedReply ?? replyFor(turn, names, funny, nonceFor(turn, names), variantFor(turn))
        if (body.stream === false) {
          res.writeHead(200, { 'Content-Type': 'application/json' })
          res.end(
            JSON.stringify({
              model,
              created_at: new Date(0).toISOString(),
              message: { role: 'assistant', content: reply },
              response: reply,
              done: true,
              done_reason: 'stop',
              prompt_eval_count: 42,
              eval_count: reply.split(' ').length,
            }),
          )
          return
        }
        const stream = () => {
          res.writeHead(200, { 'Content-Type': 'application/x-ndjson' })
          // Like the real server: `think: false` (the app's switch off) silences a model that thinks.
          if (thinking && body.think !== false) {
            res.write(`${JSON.stringify({ model, created_at: new Date(0).toISOString(), message: { role: 'assistant', content: '', thinking }, done: false })}\n`)
          }
          for (const chunk of chatChunks(reply, model)) res.write(`${chunk}\n`)
          res.end()
        }
        if (chatDelayMs > 0) setTimeout(stream, chatDelayMs)
        else stream()
        return
      }

      res.writeHead(404, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: `fake-ollama: rota não implementada (${path})` }))
    })
  })

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo

  return {
    baseUrl: `http://127.0.0.1:${port}`,
    requests,
    telegram,
    setChatDelay: (ms) => {
      chatDelayMs = ms
    },
    setReply: (text) => {
      fixedReply = text
    },
    setThinking: (text) => {
      thinking = text
    },
    scriptTurn: (asked, steps) => scripted.add(asked, steps),
    scriptFirstMove: (asked, call) => scripted.addFirstMove(asked, call),
    readAhead,
    scriptReviews: (verdicts) => scripted.review(verdicts),
    playCassette: (next) => {
      cassette = next
    },
    failChat: (asked, times, status, error) => {
      failing = { asked, times, status, error }
    },
    refuseCloudKey: (refuse) => {
      cloudKeyRefused = refuse
    },
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections?.()
        server.close(() => resolve())
      }),
  }
}
