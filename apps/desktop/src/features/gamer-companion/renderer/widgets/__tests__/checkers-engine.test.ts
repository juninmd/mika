import { describe, expect, it } from 'vitest'
import {
  applyMove,
  type Board,
  type CheckersState,
  checkersBeat,
  chooseMikaMove,
  countPieces,
  legalMoves,
  type Move,
  otherSide,
  type Piece,
  type Side,
  startCheckers,
} from '../checkers-engine'
import type { MiniGameLevel } from '../mini-game-level'

/** `u`/`U` = the user's man/king, `m`/`M` = Mika's; the user moves up. */
function boardOf(...rows: string[]): Board {
  return rows
    .join('')
    .split('')
    .map((c): Piece | null => {
      if (c === '.') return null
      return { side: c.toLowerCase() === 'u' ? 'user' : 'mika', king: c === c.toUpperCase() }
    })
}

function state(board: Board, turn: Side = 'user', quietKingMoves = 0): CheckersState {
  return { board, turn, quietKingMoves }
}

const at = (row: number, col: number) => row * 8 + col
const E = '........'

describe('checkers rules', () => {
  it('starts with 12 pieces each and 7 opening moves for the user', () => {
    const { board } = startCheckers()
    expect([countPieces(board, 'user'), countPieces(board, 'mika')]).toEqual([12, 12])
    expect(legalMoves(board, 'user')).toHaveLength(7)
  })

  it('a capture is mandatory, and a man may capture backwards', () => {
    const board = boardOf(E, E, E, '..u.....', '...m....', E, 'u.......', E)
    expect(legalMoves(board, 'user')).toEqual([{ path: [at(3, 2), at(5, 4)], captured: [at(4, 3)] }])
  })

  it('law of the majority: only the capture that takes the most pieces is legal', () => {
    const board = boardOf(E, E, '....m...', E, '..m.....', '.u...m..', '......u.', E)
    const moves = legalMoves(board, 'user')
    expect(moves).toEqual([{ path: [at(5, 1), at(3, 3), at(1, 5)], captured: [at(4, 2), at(2, 4)] }])
  })

  it('a flying king captures from afar and may land on any free square behind', () => {
    const board = boardOf(E, E, E, '...m....', E, E, 'U.......', E)
    const landings = legalMoves(board, 'user').map((move) => move.path.at(-1))
    expect(landings).toEqual([at(2, 4), at(1, 5), at(0, 6)])
  })

  it('a chain may come back to where it started, but never jumps the same piece twice', () => {
    const board = boardOf(E, E, E, '..m.m...', E, '..m.m...', '...u....', E)
    const [move] = legalMoves(board, 'user')
    expect(move?.path.at(-1)).toBe(at(6, 3))
    expect(new Set(move?.captured).size).toBe(4)
    const next = applyMove(state(board), move as never)
    expect([countPieces(next.board, 'user'), countPieces(next.board, 'mika')]).toEqual([1, 0])
  })

  it('a man that only passes through the last row is not crowned', () => {
    const passing = boardOf(E, '..m.m...', '.u......', E, E, E, E, 'm.......')
    const [through] = legalMoves(passing, 'user')
    expect(through?.path).toEqual([at(2, 1), at(0, 3), at(2, 5)])
    expect(applyMove(state(passing), through as never).board[at(2, 5)]).toEqual({ side: 'user', king: false })

    const arriving = boardOf(E, '..u.....', E, E, E, E, E, 'm.......')
    const next = applyMove(state(arriving), { path: [at(1, 2), at(0, 1)], captured: [] })
    expect(next.board[at(0, 1)]).toEqual({ side: 'user', king: true })
  })

  it('whoever has no legal move loses, and 20 idle king moves each is a draw', () => {
    const last = boardOf(E, E, E, '...m....', '..u.....', E, E, E)
    const [take] = legalMoves(last, 'user')
    expect(applyMove(state(last), take as never).winner).toBe('user')

    const idle = boardOf('.M......', E, E, E, E, E, E, '......U.')
    const quiet = { path: [at(7, 6), at(6, 7)], captured: [] }
    expect(applyMove(state(idle, 'user', 38), quiet).winner).toBeUndefined()
    expect(applyMove(state(idle, 'user', 39), quiet).winner).toBe('draw')
  })
})

/** The same position from the other chair, so Mika's own code can play the user. */
const mirror = (board: Board): Board =>
  [...board].reverse().map((piece) => piece && { ...piece, side: otherSide(piece.side) })

function playMatch(mika: MiniGameLevel, user: MiniGameLevel): CheckersState {
  let match = startCheckers()
  const first = () => 0
  while (!match.winner) {
    if (match.turn === 'mika') {
      match = applyMove(match, chooseMikaMove(match.board, first, mika) as Move)
      continue
    }
    const { path, captured } = chooseMikaMove(mirror(match.board), first, user) as Move
    match = applyMove(match, { path: path.map((at) => 63 - at), captured: captured.map((at) => 63 - at) })
  }
  return match
}

describe('Mika at checkers', () => {
  it('loses to a normal player on easy and beats an easy one on normal', () => {
    expect(playMatch('easy', 'normal').winner).toBe('user')
    expect(playMatch('normal', 'easy').winner).toBe('mika')
  })

  it('does not walk into a capture when she has a safe move', () => {
    const board = boardOf(E, '.m......', E, '.....m..', E, '....u...', E, E)
    const move = chooseMikaMove(board, () => 0)
    const reply = legalMoves(applyMove(state(board, 'mika'), move as never).board, 'user')
    expect(reply.every((answer) => answer.captured.length === 0)).toBe(true)
  })

  it('reacts to captures and crowns, telling a chain from a single piece', () => {
    const chain = boardOf('........', '..m.....', '...u....', E, '.....u..', E, E, 'u.......')
    const before = state(chain, 'mika')
    const [take] = legalMoves(chain, 'mika')
    expect(take?.captured).toHaveLength(2)
    expect(checkersBeat(before, applyMove(before, take as never))).toBe('mikaChain')

    const crown = state(boardOf(E, '..u.....', E, E, E, E, 'm.......', E))
    expect(checkersBeat(crown, applyMove(crown, { path: [at(1, 2), at(0, 1)], captured: [] }))).toBe('userKing')
  })
})
