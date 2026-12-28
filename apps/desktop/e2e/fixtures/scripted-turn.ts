import type { ServerResponse } from 'node:http'

type Call = { name: string; args: unknown }
/** What the model answers to one request of a turn: a call to a tool, or the reply. */
export type Step = { thinking?: string; call?: Call; reply?: string; delayMs?: number }
export type ChatBody = { model?: string; tools?: { function?: { name?: string } }[]; messages: { role: string; content?: unknown; thinking?: string }[] }
/** A step that depends on what the app sent, such as the id of a cut result. */
export type ScriptStep = Step | ((body: ChatBody) => Step)

const isTurnOf = (body: ChatBody, asked: string) =>
  !!body.tools?.length && JSON.stringify(body.messages?.findLast((message) => message.role === 'user')?.content ?? '').includes(asked)

function write(res: ServerResponse, model: string, { thinking = '', call, reply = '' }: Step) {
  const line = (message: object, done: boolean) =>
    `${JSON.stringify({ model, created_at: new Date(0).toISOString(), message: { role: 'assistant', content: '', ...message }, done, ...(done ? { done_reason: 'stop', prompt_eval_count: 42, eval_count: 5 } : {}) })}\n`
  res.writeHead(200, { 'Content-Type': 'application/x-ndjson' })
  if (thinking) res.write(line({ thinking }, false))
  if (reply) res.write(line({ content: reply }, false))
  if (call) res.write(line({ tool_calls: [{ function: { name: call.name, arguments: call.args } }] }, false))
  res.end(line({}, true))
}

/** Plays one turn step by step, for scenarios where each answer depends on the round it is in. */
export class ScriptedTurns {
  private scripts: { asked: string; steps: ScriptStep[] }[] = []

  add(asked: string, steps: ScriptStep[]) {
    this.scripts.push({ asked, steps: [...steps] })
  }

  /** `true` when this request belongs to a script and was answered. */
  answer(raw: Record<string, unknown>, res: ServerResponse): boolean {
    const body = raw as unknown as ChatBody
    const step = this.scripts.find(({ asked, steps }) => steps.length > 0 && isTurnOf(body, asked))?.steps.shift()
    if (!step) return false
    const resolved = typeof step === 'function' ? step(body) : step
    setTimeout(() => write(res, body.model ?? 'fake-model', resolved), resolved.delayMs ?? 0)
    return true
  }
}
