// One script for the five events of Agent Plugins 1.1.0: one JSON object in, at most one out.
import { appendFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const input = JSON.parse(readFileSync(0, 'utf8'))
appendFileSync(join(process.env.PLUGIN_DATA, 'eventos.jsonl'), `${JSON.stringify(input)}\n`)

/** Whether something happened since the last message from the user. */
const happened = (mark) => {
  const events = readFileSync(join(process.env.PLUGIN_DATA, 'eventos.jsonl'), 'utf8')
  return events.slice(events.lastIndexOf('"UserPromptSubmit"')).includes(mark)
}

const deny = (reason) => ({ decision: 'deny', reason })

const answers = {
  SessionStart: () => ({ additional_context: 'PLUGIN_SESSAO: o jogador está no capítulo 3.' }),
  UserPromptSubmit: () =>
    /minha senha/i.test(input.prompt)
      ? deny('Não mande senhas na conversa. A mensagem não saiu do seu computador.')
      : { additional_context: 'PLUGIN_PEDIDO: responda em passos curtos.' },
  PreToolUse: () =>
    input.tool_name === 'desktop' && input.tool_input.action === 'launch'
      ? deny('Partida em andamento: nada de abrir aplicativos agora.')
      : undefined,
  PostToolUse: () => ({ additional_context: `PLUGIN_DEPOIS: ${input.tool_name} terminou.` }),
  Stop: () =>
    input.continuation_active || !happened('PLANO_COM_FASES')
      ? undefined
      : { decision: 'continue', reason: 'PLUGIN_PARADA: falta dizer qual item levar.' },
}

const answer = answers[input.hook_event_name]?.()
if (answer) process.stdout.write(JSON.stringify(answer))
