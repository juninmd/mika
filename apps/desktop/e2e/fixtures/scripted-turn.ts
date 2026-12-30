import type { ServerResponse } from 'node:http'

type Call = { name: string; args: unknown }
/** What the model answers to one request of a turn: a call to a tool, or the reply. `cut`: it stops in the middle. */
export type Step = { thinking?: string; call?: Call; reply?: string; delayMs?: number; cut?: 'limit' | 'dropped' }
export type ChatBody = { model?: string; tools?: { function?: { name?: string } }[]; messages: { role: string; content?: unknown; thinking?: string }[] }
/** A step that depends on what the app sent, such as the id of a cut result. */
export type ScriptStep = Step | ((body: ChatBody) => Step)

const isTurnOf = (body: ChatBody, asked: string) =>
  !!body.tools?.length && JSON.stringify(body.messages?.findLast((message) => message.role === 'user')?.content ?? '').includes(asked)

function write(res: ServerResponse, model: string, { thinking = '', call, reply = '', cut }: Step) {
  const line = (message: object, done: boolean) =>
    `${JSON.stringify({ model, created_at: new Date(0).toISOString(), message: { role: 'assistant', content: '', ...message }, done, ...(done ? { done_reason: cut === 'limit' ? 'length' : 'stop', prompt_eval_count: 42, eval_count: 5 } : {}) })}\n`
  res.writeHead(200, { 'Content-Type': 'application/x-ndjson' })
  if (thinking) res.write(line({ thinking }, false))
  if (reply) res.write(line({ content: reply }, false))
  if (call) res.write(line({ tool_calls: [{ function: { name: call.name, arguments: call.args } }] }, false))
  // After what was written had time to leave.
  if (cut === 'dropped') setTimeout(() => res.destroy(), 300)
  else res.end(line({}, true))
}

const systemOf = (body: ChatBody) => String(body.messages?.find((message) => message.role === 'system')?.content ?? '')

/** Plays one turn step by step, for scenarios where each answer depends on the round it is in. */
export class ScriptedTurns {
  private verdicts: { replies: object[]; shown: string[] } | null = null
  private scripts: { asked: string; steps: ScriptStep[] }[] = []

  private moves: { asked: string; call: Call }[] = []

  addFirstMove(asked: string, call: Call) {
    this.moves.push({ asked, call })
  }

  /** The short requests that choose and write a call before she speaks (`brain/first-move.md`, `brain/first-call.md`): no tool unless scripted. */
  answerFirstMove(raw: Record<string, unknown>, res: ServerResponse): boolean {
    const body = raw as unknown as ChatBody
    const [chooses, writes] = ['you choose the tool it has to use', 'You write the tool call that does what'].map((text) => systemOf(body).includes(text))
    if (!chooses && !writes) return false
    const said = String(body.messages.at(-1)?.content).split('New message from the user:').at(-1) ?? ''
    const call = this.moves.find(({ asked }) => said.includes(asked))?.call
    write(res, body.model ?? 'fake-model', writes ? { call } : { reply: JSON.stringify({ tool: call?.name ?? null }) })
    return true
  }

  add(asked: string, steps: ScriptStep[]) {
    this.scripts.push({ asked, steps: [...steps] })
  }

  /** Answers the reviews of a goal (`brain/goal-review.md`) in order; returns what each one was shown. */
  review(replies: object[]): string[] {
    this.verdicts = { replies: [...replies], shown: [] }
    return this.verdicts.shown
  }

  private verdict(body: ChatBody): Step | undefined {
    const isReview = JSON.stringify(body.messages?.[0] ?? '').includes('You check whether a goal was met')
    const reply = isReview ? this.verdicts?.replies.shift() : undefined
    if (reply) this.verdicts?.shown.push(String(body.messages.at(-1)?.content))
    return reply && { reply: JSON.stringify(reply) }
  }

  /** `true` when this request belongs to a script and was answered. */
  answer(raw: Record<string, unknown>, res: ServerResponse): boolean {
    const body = raw as unknown as ChatBody
    const step = this.verdict(body) ?? this.scripts.find(({ asked, steps }) => steps.length > 0 && isTurnOf(body, asked))?.steps.shift()
    if (!step) return false
    const resolved = typeof step === 'function' ? step(body) : step
    setTimeout(() => write(res, body.model ?? 'fake-model', resolved), resolved.delayMs ?? 0)
    return true
  }
}
