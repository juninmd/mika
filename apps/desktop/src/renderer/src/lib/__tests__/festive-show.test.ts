import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BODY_ACTION_SECONDS } from '../../components/avatar/vrm-body-rig'
import { celebrationAround, FESTIVE_DATES } from '../festive-calendar'
import { rehearsalCues, runShow, SHOW_ENDS, SHOW_STARTS, type ShowCue, showCues } from '../festive-show'

const at = (y: number, m: number, d: number, h = 0, min = 0, s = 0) => new Date(y, m - 1, d, h, min, s)

describe('a virada para uma data', () => {
  it.each([
    ['christmas', at(2026, 12, 25)],
    ['new-year', at(2027, 1, 1)],
    ['carnival', at(2027, 2, 6)],
    ['easter', at(2027, 3, 28)],
    ['geek-pride', at(2027, 5, 25)],
    ['valentines', at(2027, 6, 12)],
    ['festa-junina', at(2027, 6, 24)],
    ['halloween', at(2027, 10, 31)],
  ] as const)('%s começa um minuto antes e continua depois da meia-noite', (date, midnight) => {
    const around = (seconds: number) => celebrationAround(new Date(+midnight + seconds * 1000), 60, 45)
    expect(around(-60)).toEqual({ date, zero: +midnight })
    expect(around(-61)).toBeNull()
    expect(around(0)).toEqual({ date, zero: +midnight })
    expect(around(45)).toBeNull()
  })

  // Santa's hat comes out on the 1st, but nobody counts down to December 1st, nor to the end of the party.
  it.each([at(2026, 12, 1), at(2026, 12, 31), at(2027, 1, 2), at(2027, 6, 1), at(2027, 2, 7)])(
    'não há contagem para %s',
    (midnight) => {
      expect(celebrationAround(new Date(+midnight - 5000), 60, 45)).toBeNull()
    },
  )
})

describe('o roteiro da festa', () => {
  const emotes = (cues: readonly ShowCue[]) => cues.flatMap((cue) => ('emote' in cue ? [cue] : []))

  it.each(FESTIVE_DATES)('%s: conta de 10 a 1 e nenhuma animação corta a anterior no meio', (date) => {
    const cues = showCues(date, 2027)
    const numbers = cues.flatMap((cue) => ('burst' in cue && cue.burst === 'count' ? [[cue.at, cue.text]] : []))
    expect(numbers).toEqual(Array.from({ length: 10 }, (_, i) => [i - 10, String(10 - i)]))

    const party = emotes(cues).filter(({ emote }) => emote !== 'midnight')
    expect(SHOW_STARTS + BODY_ACTION_SECONDS.midnight).toBeLessThanOrEqual(party[0].at)
    for (const [i, { at: start, emote }] of party.entries()) {
      const ends = start + BODY_ACTION_SECONDS[emote]
      expect(ends, emote).toBeLessThanOrEqual(party[i + 1]?.at ?? SHOW_ENDS)
    }
  })

  it('ela segura o relógio desde o primeiro segundo e o retoma na contagem final', () => {
    const holds = emotes(showCues('christmas', 2026)).filter(({ emote }) => emote === 'midnight')
    expect(holds.map((cue) => cue.at)).toEqual([SHOW_STARTS, -10])
  })

  it('o Ano-Novo mostra o ano e tem a festa mais longa', () => {
    const cues = showCues('new-year', 2027)
    expect(cues).toContainEqual(expect.objectContaining({ at: 0, burst: 'year', text: '2027' }))
    for (const date of FESTIVE_DATES.filter((name) => name !== 'new-year')) {
      expect(emotes(cues).length).toBeGreaterThan(emotes(showCues(date, 2027)).length)
    }
  })

  it('o ensaio pela roda não gasta uma fala dela', () => {
    expect(rehearsalCues(2027).filter((cue) => 'say' in cue)).toEqual([])
  })
})

describe('tocar o roteiro', () => {
  beforeEach(() => vi.useFakeTimers({ now: 1_000_000 }))
  afterEach(() => vi.useRealTimers())
  const cues: ShowCue[] = [
    { at: -60, until: -12, emote: 'midnight' },
    { at: -10, burst: 'count', text: '10' },
    { at: 0, until: 5, headline: true },
  ]
  const play = (zero: number) => {
    const seen: [number, ShowCue][] = []
    const stop = runShow(cues, zero, (cue) => seen.push([Math.round((Date.now() - zero) / 1000), cue]))
    return { seen, stop }
  }

  it('cada deixa cai no seu segundo', () => {
    const { seen } = play(Date.now() + 60_000)
    vi.advanceTimersByTime(61_000)
    expect(seen.map(([second]) => second)).toEqual([-60, -10, 0])
  })

  it('quem abre o app no meio do minuto pega a contagem andando, sem as deixas que já passaram', () => {
    const { seen } = play(Date.now() + 30_000)
    vi.advanceTimersByTime(1)
    expect(seen).toEqual([[-30, cues[0]]])
    const late = play(Date.now() + 4000)
    vi.advanceTimersByTime(5000)
    expect(late.seen.map(([, cue]) => cue)).toEqual([cues[2]])
  })

  // Timers of a sleeping PC all fire at once when it wakes up.
  it('o PC que dormiu na contagem não despeja tudo ao acordar', () => {
    const { seen } = play(Date.now() + 60_000)
    vi.advanceTimersByTime(1)
    vi.setSystemTime(Date.now() + 3_600_000)
    vi.runAllTimers()
    expect(seen).toHaveLength(1)
  })

  it('parar cala o que ainda viria', () => {
    const { seen, stop } = play(Date.now() + 20_000)
    vi.advanceTimersByTime(1)
    stop()
    vi.advanceTimersByTime(60_000)
    expect(seen).toHaveLength(1)
  })
})
