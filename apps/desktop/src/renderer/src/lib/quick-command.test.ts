import { describe, expect, it } from 'vitest'
import { parseQuickCommand } from './quick-command'

const parse = (text: string) => parseQuickCommand(text, 'Timer')

describe('parseQuickCommand', () => {
  it.each([
    ['aumenta o volume', { action: 'volume', direction: 'up' }],
    ['Mika, abaixa o som um pouco, por favor.', { action: 'volume', direction: 'down', amount: 5 }],
    ['silencia o som', { action: 'volume', direction: 'mute' }],
    ['desmuta o som', { action: 'volume', direction: 'unmute' }],
    ['Pausa a música!', { action: 'media', command: 'play_pause' }],
    ['próxima música', { action: 'media', command: 'next' }],
    ['skip this song', { action: 'media', command: 'next' }],
    ['toca a música anterior', { action: 'media', command: 'previous' }],
  ])('%s', (text, args) => {
    expect(parse(text)).toMatchObject({ tool: 'pc_control', args })
  })

  it.each([
    ['me lembra em 10 minutos de tirar a pizza do forno', 'tirar a pizza do forno', 10, 'minutes'],
    ['Me lembra de ligar pra Ana daqui a duas horas', 'ligar pra Ana', 2, 'hours'],
    ['me avisa daqui a meia hora que acabou a reunião', 'acabou a reunião', 30, 'minutes'],
    ['remind me to stretch in 1 hour', 'stretch', 1, 'hours'],
    ['recuérdame en 5 minutos sacar la basura', 'sacar la basura', 5, 'minutes'],
    ['coloca um timer de 15 minutos', 'Timer (15 minutos)', 15, 'minutes'],
  ])('%s', (text, subject, amount, unit) => {
    expect(parse(text)).toMatchObject({ tool: 'reminder', args: { action: 'schedule', subject, amount, unit } })
  })

  // Only a whole order runs by itself; the rest is a conversation, or needs her to decide something.
  it.each([
    'não aumenta o volume',
    'aumenta o volume do inimigo no jogo?',
    'por que a próxima música sempre demora?',
    'me lembra todo dia em 10 minutos de beber água',
    'me lembra amanhã de ligar pra Ana',
    'me lembra em alguns minutos de sair',
    'você lembra daquela música?',
  ])('leaves "%s" to Mika', (text) => {
    expect(parse(text)).toBeNull()
  })
})
