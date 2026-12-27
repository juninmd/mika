/**
 * Short orders that already say everything ("aumenta o volume", "me lembra em 10 minutos de tirar a pizza")
 * run right away through the same tools Mika uses, without waiting for a model turn, and also offline.
 * Only a whole sentence matches: anything else is a conversation and goes to her.
 */

type Unit = 'minutes' | 'hours'
export type QuickCommandId =
  | 'volumeUp'
  | 'volumeDown'
  | 'volumeMute'
  | 'volumeUnmute'
  | 'playPause'
  | 'nextTrack'
  | 'previousTrack'
  | 'reminder'
  | 'timer'

export type QuickCommand = {
  id: QuickCommandId
  tool: 'pc_control' | 'reminder'
  args: Record<string, unknown>
}

const NUMBER_WORDS: Record<string, number> = {
  um: 1,
  uma: 1,
  dois: 2,
  duas: 2,
  tres: 3,
  quatro: 4,
  cinco: 5,
  dez: 10,
  quinze: 15,
  vinte: 20,
  trinta: 30,
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  ten: 10,
  fifteen: 15,
  twenty: 20,
  thirty: 30,
  un: 1,
  una: 1,
  dos: 2,
  cuatro: 4,
  diez: 10,
  veinte: 20,
  treinta: 30,
}

const HALF_HOUR = 'meia hora|half an hour|media hora'
const SPAN = `(${HALF_HOUR}|(?:\\d{1,3}|\\p{L}+) (?:min|minutos?|minutes?|horas?|hours?|h))`
const PT_ASK = '(?:me )?(?:lembra|lembre|avisa|avise)(?:[- ]me)?'

const REMINDERS: RegExp[] = [
  `^${PT_ASK} (?:em|daqui a|daqui) ${SPAN} (?:de|pra|para|que) (?<subject>.+)$`,
  `^${PT_ASK} (?:de|pra|para|que) (?<subject>.+) (?:em|daqui a|daqui) ${SPAN}$`,
  `^remind me in ${SPAN} (?:to|that|about) (?<subject>.+)$`,
  `^remind me (?:to|that|about) (?<subject>.+) in ${SPAN}$`,
  `^(?:recu[eé]rdame|av[ií]same) en ${SPAN} (?:de |que )?(?<subject>.+)$`,
  `^(?:recu[eé]rdame|av[ií]same) (?:de |que )?(?<subject>.+) en ${SPAN}$`,
].map((source) => new RegExp(source, 'iu'))

const TIMERS: RegExp[] = [
  `^(?:(?:coloca|p[oõ]e|bota|faz|cria|inicia|liga) )?(?:um )?timer (?:de|para|pra) ${SPAN}$`,
  `^(?:(?:set|start) )?(?:a )?timer for ${SPAN}$`,
  `^(?:pon )?(?:un )?temporizador de ${SPAN}$`,
].map((source) => new RegExp(source, 'iu'))

/** "todo dia", "every day": a repeating reminder has more to decide than a span, so it is hers to set up. */
const REPEATS = /\b(?:todo dia|todos os dias|toda|every|cada|todos los d[ií]as)\b/iu

const volume = (id: QuickCommandId, direction: string, amount?: number) => (): QuickCommand => ({
  id,
  tool: 'pc_control',
  args: { action: 'volume', direction, ...(amount ? { amount } : {}) },
})
const media = (id: QuickCommandId, command: string) => (): QuickCommand => ({
  id,
  tool: 'pc_control',
  args: { action: 'media', command },
})

const SOUND = '(?:o |the |el )?(?:volume|som|sound|volumen|sonido)'
const TRACK = '(?:m[uú]sica|faixa|song|track|canci[oó]n)'
const PLAYING = '(?:a |o |the |la |el )?(?:m[uú]sica|v[ií]deo|som|music|video|song)'

const PC_ORDERS: Array<[RegExp, () => QuickCommand]> = (
  [
    [
      `(?:aumenta|aumente|sobe|suba|turn up|sube) ${SOUND} (?:um pouco|a little|a bit|un poco)`,
      volume('volumeUp', 'up', 5),
    ],
    [`(?:aumenta|aumente|sobe|suba|turn up|sube) ${SOUND}`, volume('volumeUp', 'up')],
    ['volume up', volume('volumeUp', 'up')],
    [
      `(?:abaixa|abaixe|baixa|baixe|diminui|diminua|turn down|baja) ${SOUND} (?:um pouco|a little|a bit|un poco)`,
      volume('volumeDown', 'down', 5),
    ],
    [`(?:abaixa|abaixe|baixa|baixe|diminui|diminua|turn down|baja) ${SOUND}`, volume('volumeDown', 'down')],
    ['volume down', volume('volumeDown', 'down')],
    [`(?:muta|mute|tira|silencia) ${SOUND}`, volume('volumeMute', 'mute')],
    [`(?:desmuta|unmute) ${SOUND}`, volume('volumeUnmute', 'unmute')],
    [`(?:pausa|pause|para|continua|continue|despausa|resume|reanuda) ${PLAYING}`, media('playPause', 'play_pause')],
    [
      `(?:pr[oó]xima|next|siguiente|pula (?:a|essa)|pular|passa (?:a|essa)|skip(?: this)?) ${TRACK}`,
      media('nextTrack', 'next'),
    ],
    [
      `(?:(?:volta|toca) (?:a )?${TRACK} anterior|${TRACK} anterior|previous ${TRACK})`,
      media('previousTrack', 'previous'),
    ],
  ] as Array<[string, () => QuickCommand]>
).map(([source, build]) => [new RegExp(`^${source}$`, 'iu'), build])

/** Drops what people wrap around an order: her name first, "por favor" and the final stop last. */
function bareOrder(text: string): string {
  return text
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/^(?:(?:ei|oi|hey|ok) )?mika[,!:]? /iu, '')
    .replace(/[.!…]+$/u, '')
    .replace(/,? (?:por favor|please)$/iu, '')
}

function parseSpan(span: string): { amount: number; unit: Unit } | null {
  if (new RegExp(`^(?:${HALF_HOUR})$`, 'iu').test(span)) return { amount: 30, unit: 'minutes' }
  const [count = '', unit = ''] = span.toLowerCase().split(' ')
  const amount = /^\d+$/.test(count) ? Number(count) : NUMBER_WORDS[count.normalize('NFD').replace(/\p{M}/gu, '')]
  return amount ? { amount, unit: unit.startsWith('h') ? 'hours' : 'minutes' } : null
}

function matchReminder(order: string): QuickCommand | null {
  if (REPEATS.test(order)) return null
  for (const pattern of REMINDERS) {
    const match = pattern.exec(order)
    const subject = match?.groups?.subject?.trim()
    const span = match?.slice(1).find((group) => group && group !== match.groups?.subject)
    const when = subject && span ? parseSpan(span) : null
    if (when) return { id: 'reminder', tool: 'reminder', args: { action: 'schedule', subject, ...when } }
  }
  return null
}

function matchTimer(order: string, timerSubject: string): QuickCommand | null {
  for (const pattern of TIMERS) {
    const span = pattern.exec(order)?.[1]
    const when = span ? parseSpan(span) : null
    if (when) {
      const subject = `${timerSubject} (${span})`
      return { id: 'timer', tool: 'reminder', args: { action: 'schedule', subject, ...when } }
    }
  }
  return null
}

/** `timerSubject` names a timer in her reminder list, where every entry needs a subject. */
export function parseQuickCommand(text: string, timerSubject: string): QuickCommand | null {
  const order = bareOrder(text)
  const pcOrder = PC_ORDERS.find(([pattern]) => pattern.test(order))
  return pcOrder?.[1]() ?? matchTimer(order, timerSubject) ?? matchReminder(order)
}
