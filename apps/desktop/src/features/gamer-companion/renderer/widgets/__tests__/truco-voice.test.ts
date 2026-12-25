import { describe, expect, it } from 'vitest'
import { callTruco, respondToCall, startTrucoRound, type TrucoGameState } from '../truco-engine'
import { trucoVoiceMoves } from '../truco-voice'

const onTurn = (turn: 'user' | 'mika'): TrucoGameState => ({ ...startTrucoRound(), turn, leader: turn })

describe('what the player may say at the truco table', () => {
  it('offers the first call on the player turn and nothing while Mika plays', () => {
    expect(trucoVoiceMoves(onTurn('user'))).toEqual(['truco'])
    expect(trucoVoiceMoves(onTurn('mika'))).toEqual([])
  })

  it('answers a call from Mika by accepting, running or asking for the next stake', () => {
    expect(trucoVoiceMoves(callTruco(onTurn('mika'), 'mika'))).toEqual(['accept', 'fold', 'seis'])
  })

  it('has nothing to say while waiting for Mika, nor a raise above doze', () => {
    expect(trucoVoiceMoves(callTruco(onTurn('user'), 'user'))).toEqual([])
    const doze: TrucoGameState = { ...onTurn('user'), phase: 'responding', pendingCall: { by: 'mika', level: 4 } }
    expect(trucoVoiceMoves(doze)).toEqual(['accept', 'fold'])
  })

  it('only lets who accepted the last stake ask for the next one', () => {
    const accepted = respondToCall(callTruco(onTurn('mika'), 'mika'), 'user', 'accept')
    expect(trucoVoiceMoves({ ...accepted, turn: 'user' })).toEqual(['seis'])
  })

  it('takes the decision of the mao de onze out loud', () => {
    expect(trucoVoiceMoves({ ...onTurn('user'), phase: 'maoDeOnze', maoDeOnzePlayer: 'user' })).toEqual([
      'accept',
      'fold',
    ])
  })
})
