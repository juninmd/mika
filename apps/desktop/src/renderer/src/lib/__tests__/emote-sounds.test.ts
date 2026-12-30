import { GAME_ACTIONS } from '@mika/sdk/contracts'
import { describe, expect, it } from 'vitest'
import { BODY_ACTION_SECONDS } from '../../components/avatar/vrm-body-rig'
import { DEFAULT_SOUND_VOLUME, EMOTE_SOUNDS, type SoundId, soundVolumeFromConfig } from '../emote-sounds'
import { SOUND_RECIPES } from '../sound-recipes'

const lengthOf = (id: SoundId): number =>
  Math.max(
    ...SOUND_RECIPES[id].map(
      ({ at = 0, seconds, repeat }) => at + seconds + (repeat ? (repeat.count - 1) * repeat.every : 0),
    ),
  )

describe('sons das animações', () => {
  it('volume: desligado cala, sem config usa o padrão, fora da faixa é contido', () => {
    expect(soundVolumeFromConfig(false, 80)).toBe(0)
    expect(soundVolumeFromConfig(undefined, undefined)).toBe(DEFAULT_SOUND_VOLUME)
    expect(soundVolumeFromConfig(true, 'alto')).toBe(DEFAULT_SOUND_VOLUME)
    expect(soundVolumeFromConfig(true, 80)).toBeCloseTo(0.8)
    expect(soundVolumeFromConfig(true, 400)).toBe(1)
    expect(soundVolumeFromConfig(true, -3)).toBe(0)
  })

  // `exponentialRamp` throws on zero: one bad number and the whole sound is silently dropped.
  it('toda camada é tocável: frequências audíveis, ganho e duração positivos', () => {
    for (const [id, layers] of Object.entries(SOUND_RECIPES)) {
      expect(layers.length, id).toBeGreaterThan(0)
      for (const { from, to, gain, seconds, repeat } of layers) {
        const pitches = (repeat?.notes ?? [1]).flatMap((note) => [from * note, to * note])
        for (const pitch of pitches) {
          expect(pitch, id).toBeGreaterThanOrEqual(20)
          expect(pitch, id).toBeLessThan(20_000)
        }
        expect(gain, id).toBeGreaterThan(0)
        expect(gain, id).toBeLessThanOrEqual(1)
        expect(seconds, id).toBeGreaterThan(0)
      }
    }
  })

  it('sons longos não continuam soando depois que a animação acaba', () => {
    for (const [action, id] of [
      ['umbrella', 'rain'],
      ['sparkler', 'fizz'],
      ['junina-dress', 'forro'],
      ['quadrilha', 'forro'],
      ['bonfire-dance', 'forro'],
      ['pray', 'church-bell'],
      ['dentist-fear', 'drill'],
      ['kite', 'wind'],
      ['berimbau', 'berimbau'],
      ['alarm-clock', 'alarm'],
      ['shower', 'shower-water'],
      ['hair-dryer', 'dryer'],
      ['sweep', 'broom'],
      ['vacuum', 'vacuum'],
      ['pancake', 'sizzle'],
      ['drive-car', 'engine'],
      ['fighter-jet', 'jet'],
      ['pet-cat', 'purr'],
      ['knitting', 'needles'],
      ['feel-hot', 'dryer'],
      ['gale', 'gust'],
      ['wake-up', 'birds'],
      ['bedtime', 'snore'],
      ['nap', 'snore'],
      ['open-fridge', 'fridge-open'],
      ['water-glass', 'pour'],
    ] as const) {
      const cue = EMOTE_SOUNDS[action]?.findLast((entry) => entry.id === id)
      expect((cue?.at ?? 1) * BODY_ACTION_SECONDS[action] + lengthOf(id), action).toBeLessThanOrEqual(
        BODY_ACTION_SECONDS[action],
      )
    }
  })

  it('nenhum som de jogo continua depois que ela sai do jogo', () => {
    for (const game of GAME_ACTIONS) {
      const seconds = BODY_ACTION_SECONDS[game]
      for (const { at, id } of EMOTE_SOUNDS[game] ?? [])
        expect(at * seconds + lengthOf(id), `${game}: ${id}`).toBeLessThanOrEqual(seconds)
    }
  })
})
