import { describe, expect, it } from 'vitest'
import { readIframeMessage } from '../mini-game-iframe'

describe('readIframeMessage', () => {
  it('passes a beat in the middle of the match and a result with its beat', () => {
    const score = { user: 2, mika: 6 }
    expect(readIframeMessage({ game: 'pong', beat: 'matchPoint', score })).toEqual({
      game: 'pong',
      beat: 'matchPoint',
      score,
    })
    expect(readIframeMessage({ game: 'jokenpo', result: 'draw', beat: 'tie', score })?.result).toBe('draw')
  })

  it('tells a move of hers apart from anything else that is truthy', () => {
    expect(readIframeMessage({ game: 'pong', moved: true })?.moved).toBe(true)
    expect(readIframeMessage({ game: 'pong', moved: 'yes' })).toBeNull()
  })

  it('passes the sign of a round before it has a result, and only at rock-paper-scissors', () => {
    expect(readIframeMessage({ game: 'jokenpo', sign: 'scissors' })?.sign).toBe('scissors')
    expect(readIframeMessage({ game: 'jokenpo', sign: 'lizard' })).toBeNull()
    expect(readIframeMessage({ game: 'pong', sign: 'rock' })).toBeNull()
  })

  it('refuses unknown games, beats of another game and forged scores', () => {
    expect(readIframeMessage({ game: 'truco', result: 'win' })).toBeNull()
    expect(readIframeMessage({ game: 'pong', beat: 'mikaBlocks' })).toBeNull()
    expect(readIframeMessage('win')).toBeNull()
    expect(readIframeMessage({ game: 'pong', result: 'win', score: { user: -1, mika: '9' } })?.score).toEqual({
      user: 0,
      mika: 0,
    })
  })
})
