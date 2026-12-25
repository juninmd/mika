import type { MiniGameLevel } from './mini-game-level'

/** Brazilian checkers (damas): 8x8, men capture backwards, kings fly, the longest capture is mandatory. */
export type Side = 'user' | 'mika'
export type Piece = { side: Side; king: boolean }
export type Board = ReadonlyArray<Piece | null>
/** `path` starts at the origin square; `captured` is empty on a quiet move. */
export type Move = { path: number[]; captured: number[] }

export interface CheckersState {
  board: Board
  turn: Side
  winner?: Side | 'draw'
  lastMove?: Move
  /** Moves in a row with kings only and no capture: 20 from each side is a draw. */
  quietKingMoves: number
}

const SIZE = 8
const QUIET_KING_LIMIT = 40
const DIAGONALS = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
] as const
type Step = (typeof DIAGONALS)[number]

/** The user sits at the bottom and moves up the board. */
const FORWARD: Record<Side, number> = { user: -1, mika: 1 }
const KING_ROW: Record<Side, number> = { user: 0, mika: SIZE - 1 }

export const otherSide = (side: Side): Side => (side === 'user' ? 'mika' : 'user')
export const isDarkSquare = (square: number): boolean => (Math.floor(square / SIZE) + (square % SIZE)) % 2 === 1

function stepFrom(square: number, [dr, dc]: Step): number | null {
  const row = Math.floor(square / SIZE) + dr
  const col = (square % SIZE) + dc
  return row >= 0 && row < SIZE && col >= 0 && col < SIZE ? row * SIZE + col : null
}

export function startCheckers(): CheckersState {
  const board = Array.from({ length: SIZE * SIZE }, (_, square): Piece | null => {
    if (!isDarkSquare(square)) return null
    const row = Math.floor(square / SIZE)
    if (row < 3) return { side: 'mika', king: false }
    return row > 4 ? { side: 'user', king: false } : null
  })
  return { board, turn: 'user', quietKingMoves: 0 }
}

/** Empty squares from `square` in one direction: all of them for a king, one for a man. */
function slide(board: Board, square: number, step: Step, far: boolean): number[] {
  const squares: number[] = []
  let next = stepFrom(square, step)
  while (next !== null && !board[next]) {
    squares.push(next)
    if (!far) break
    next = stepFrom(next, step)
  }
  return squares
}

/** The piece that can be jumped in one direction and where the jump may land. */
function jump(board: Board, square: number, step: Step, piece: Piece): { over: number; landings: number[] } | null {
  let over = stepFrom(square, step)
  if (piece.king) while (over !== null && !board[over]) over = stepFrom(over, step)
  if (over === null || board[over]?.side !== otherSide(piece.side)) return null
  const landings = slide(board, over, step, piece.king)
  return landings.length > 0 ? { over, landings } : null
}

/** `board` has the moving piece lifted. A captured piece stays as an obstacle until the move ends. */
function captureChains(board: Board, piece: Piece, move: Move): Move[] {
  const here = move.path.at(-1) as number
  const longer = DIAGONALS.flatMap((step) => {
    const hit = jump(board, here, step, piece)
    if (!hit || move.captured.includes(hit.over)) return []
    return hit.landings.flatMap((landing) =>
      captureChains(board, piece, { path: [...move.path, landing], captured: [...move.captured, hit.over] }),
    )
  })
  if (longer.length > 0) return longer
  return move.captured.length > 0 ? [move] : []
}

function quietMoves(board: Board, from: number, piece: Piece): Move[] {
  const steps = piece.king ? DIAGONALS : DIAGONALS.filter(([dr]) => dr === FORWARD[piece.side])
  return steps.flatMap((step) => slide(board, from, step, piece.king)).map((to) => ({ path: [from, to], captured: [] }))
}

/** Lei da maioria: when there is a capture, only the ones that take the most pieces are legal. */
export function legalMoves(board: Board, side: Side): Move[] {
  const own = board.flatMap((piece, square) => (piece?.side === side ? [{ piece, square }] : []))
  const captures = own.flatMap(({ piece, square }) =>
    captureChains(board.with(square, null), piece, { path: [square], captured: [] }),
  )
  if (captures.length === 0) return own.flatMap(({ piece, square }) => quietMoves(board, square, piece))
  const most = Math.max(...captures.map((move) => move.captured.length))
  return captures.filter((move) => move.captured.length === most)
}

function movePiece(board: Board, move: Move): Board {
  const from = move.path[0] as number
  const to = move.path.at(-1) as number
  const piece = board[from] as Piece
  // Only a man that ENDS its move on the last row is crowned.
  const king = piece.king || Math.floor(to / SIZE) === KING_ROW[piece.side]
  const next = [...board]
  next[from] = null
  for (const square of move.captured) next[square] = null
  next[to] = { side: piece.side, king }
  return next
}

export function applyMove(state: CheckersState, move: Move): CheckersState {
  const mover = state.board[move.path[0] as number] as Piece
  const board = movePiece(state.board, move)
  const turn = otherSide(state.turn)
  const quietKingMoves = mover.king && move.captured.length === 0 ? state.quietKingMoves + 1 : 0
  const stuck = legalMoves(board, turn).length === 0
  const winner = stuck ? state.turn : quietKingMoves >= QUIET_KING_LIMIT ? 'draw' : undefined
  return { board, turn, lastMove: move, quietKingMoves, winner }
}

export function countPieces(board: Board, side: Side): number {
  return board.filter((piece) => piece?.side === side).length
}

export function countKings(board: Board, side: Side): number {
  return board.filter((piece) => piece?.side === side && piece.king).length
}

const MAN_VALUE = 100
const KING_VALUE = 280
const WIN_VALUE = 100_000

function pieceValue(piece: Piece, square: number): number {
  if (piece.king) return KING_VALUE
  const row = Math.floor(square / SIZE)
  const advanced = piece.side === 'mika' ? row : SIZE - 1 - row
  return MAN_VALUE + advanced * 3
}

function evaluate(board: Board, side: Side): number {
  return board.reduce((total, piece, square) => {
    if (!piece) return total
    return total + (piece.side === side ? 1 : -1) * pieceValue(piece, square)
  }, 0)
}

/** Negamax with alpha-beta; a pending capture is always searched, so she does not stop mid-exchange. */
function search(board: Board, side: Side, depth: number, alpha: number, beta: number): number {
  const moves = legalMoves(board, side)
  if (moves.length === 0) return -WIN_VALUE - depth
  const inExchange = (moves[0] as Move).captured.length > 0
  if (depth <= 0 && !inExchange) return evaluate(board, side)
  let best = alpha
  for (const move of moves) {
    const score = -search(movePiece(board, move), otherSide(side), depth - 1, -beta, -best)
    if (score > best) best = score
    if (best >= beta) break
  }
  return best
}

/** How many moves ahead she looks. */
const MIKA_DEPTH: Record<MiniGameLevel, number> = { easy: 1, normal: 4, hard: 6 }

/** Mika's move; ties are broken by `random`, so she does not replay the same match. */
export function chooseMikaMove(
  board: Board,
  random: () => number = Math.random,
  level: MiniGameLevel = 'normal',
): Move | undefined {
  let best = Number.NEGATIVE_INFINITY
  let top: Move[] = []
  for (const move of legalMoves(board, 'mika')) {
    // One below the best so far: a worse move is dropped early, and a tie still gets its exact score.
    const floor = best - 1
    const score = -search(movePiece(board, move), 'user', MIKA_DEPTH[level] - 1, Number.NEGATIVE_INFINITY, -floor)
    if (score > best) top = []
    if (score >= best) top.push(move)
    best = Math.max(best, score)
  }
  return top[Math.floor(random() * top.length)]
}

export type CheckersBeat = 'mikaCaptures' | 'mikaChain' | 'userCaptures' | 'mikaKing' | 'userKing'

/** What Mika would react to in the move that led from `prev` to `next`. */
export function checkersBeat(prev: CheckersState, next: CheckersState): CheckersBeat | undefined {
  const move = next.lastMove
  if (!move || next === prev || next.winner) return undefined
  const mover = prev.turn
  if (countKings(next.board, mover) > countKings(prev.board, mover)) return mover === 'mika' ? 'mikaKing' : 'userKing'
  if (move.captured.length === 0) return undefined
  if (mover === 'user') return 'userCaptures'
  return move.captured.length > 1 ? 'mikaChain' : 'mikaCaptures'
}
