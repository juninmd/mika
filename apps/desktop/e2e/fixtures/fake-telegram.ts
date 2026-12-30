import type { ServerResponse } from 'node:http'

type Button = { text: string; callback_data: string }
export type PhoneMessage = { message_id: number; chat_id: string; text: string; reply_markup?: { inline_keyboard: Button[][] } }

export type PhonePhoto = { chat_id: string; jpeg: Buffer }

const POLL_MS = 1_000

/** Read by a real parser of `multipart/form-data`: a badly closed form fails here as it would there. */
async function readPhoto(raw: Buffer, contentType: string): Promise<PhonePhoto> {
  const form = await new Response(new Uint8Array(raw), { headers: { 'Content-Type': contentType } }).formData()
  return { chat_id: String(form.get('chat_id')), jpeg: Buffer.from(await (form.get('photo') as File).arrayBuffer()) }
}

/** Telegram's Bot API as the bridge uses it. `phone` is what the person sees: an edit changes the message. */
export class FakeTelegram {
  readonly phone: PhoneMessage[] = []
  readonly photos: PhonePhoto[] = []
  private updates: { update_id: number }[] = []
  private lastId = 0

  say(from: number, text: string) {
    this.push({ message: { chat: { id: from, type: 'private' }, text } })
  }

  tap(from: number, button: Button) {
    this.push({ callback_query: { id: String(this.lastId), from: { id: from }, message: { chat: { id: from } }, data: button.callback_data } })
  }

  private push(update: object) {
    this.lastId += 1
    this.updates.push({ update_id: this.lastId, ...update })
  }

  /** `true` when `path` is a call to the bot. */
  answer(path: string, body: Record<string, unknown>, res: ServerResponse, raw: Buffer, contentType: string): boolean {
    const method = /^\/bot[^/]+\/(\w+)$/.exec(path)?.[1]
    if (!method) return false
    const reply = (result: unknown) => {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: true, result }))
    }
    if (method === 'getUpdates') {
      // Like the real one: an update is sent again until a later offset confirms it, so a poll that the app
      // gave up on loses nothing.
      this.updates = this.updates.filter((update) => update.update_id >= Number(body.offset))
      const send = () => reply(this.updates)
      if (this.updates.length > 0) send()
      else setTimeout(send, POLL_MS)
    } else if (method === 'sendMessage') {
      const message = { ...body, message_id: this.phone.length + 1 } as PhoneMessage
      this.phone.push(message)
      reply(message)
    } else if (method === 'editMessageText') {
      this.phone[Number(body.message_id) - 1] = body as PhoneMessage
      reply(body)
    } else if (method === 'sendPhoto') {
      void readPhoto(raw, contentType).then((photo) => {
        this.photos.push(photo)
        reply(true)
      })
    } else reply(true)
    return true
  }
}
