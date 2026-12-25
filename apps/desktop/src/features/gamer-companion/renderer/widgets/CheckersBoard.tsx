import { motion, useReducedMotion } from 'framer-motion'
import { Crown } from 'lucide-react'
import { memo, useCallback, useEffect, useRef, useState } from 'react'
import { type Translate, useI18n } from '../../../../renderer/src/hooks/useI18n'
import {
  applyMove,
  type CheckersState,
  checkersBeat,
  chooseMikaMove,
  countPieces,
  isDarkSquare,
  legalMoves,
  type Move,
  type Piece,
  startCheckers,
} from './checkers-engine'
import { MikaBubble, MikaLinesStatus } from './mini-game-bubble'
import type { MiniGameLevel } from './mini-game-level'
import type { MiniGameScore } from './mini-game-lines'
import { submitMiniGameResult } from './mini-game-result'
import { type GameRpc, notifyGameError, useMiniGameLines } from './use-mini-game-lines'
import { useSlowPlayer } from './use-slow-player'
import { useTableTool } from './use-table-tool'

const PIECES_PER_SIDE = 12
const MIKA_THINKING_MS = 900
const SQUARES = Array.from({ length: 64 }, (_, square) => square)

/** The score is what each side has captured so far. */
function scoreOf({ board }: CheckersState): MiniGameScore {
  return { user: PIECES_PER_SIDE - countPieces(board, 'mika'), mika: PIECES_PER_SIDE - countPieces(board, 'user') }
}

function startsWith(move: Move, picked: number[]): boolean {
  return picked.every((square, index) => move.path[index] === square)
}

function pieceLabel(piece: Piece | null | undefined, t: Translate): string {
  if (!piece) return t('settings.gamerCompanion.checkers.emptySquare')
  if (piece.side === 'user') {
    return t(piece.king ? 'settings.gamerCompanion.checkers.yourKing' : 'settings.gamerCompanion.checkers.yourPiece')
  }
  return t(piece.king ? 'settings.gamerCompanion.checkers.mikaKing' : 'settings.gamerCompanion.checkers.mikaPiece')
}

function PieceDisc({ piece, ghost }: { piece: Piece; ghost: boolean }) {
  const reduce = useReducedMotion()
  const tone = piece.side === 'user' ? 'border-info bg-info/70' : 'border-accent bg-accent/70'
  return (
    <motion.span
      aria-hidden="true"
      initial={reduce ? false : { scale: 0.6 }}
      animate={{ scale: 1 }}
      transition={{ type: 'spring', stiffness: 420, damping: 22 }}
      className={`flex size-3/4 items-center justify-center rounded-full border-2 shadow-lg ring-2 ring-inset ring-bg-deep/25 ${tone} ${ghost ? 'opacity-40' : ''}`}
    >
      {piece.king && <Crown className="size-1/2 text-bg-deep" />}
    </motion.span>
  )
}

function squareTone({ picked, target, movable, recent }: Record<'picked' | 'target' | 'movable' | 'recent', boolean>) {
  if (picked) return 'bg-info-soft ring-2 ring-inset ring-info'
  if (target) return 'bg-ok/25 ring-2 ring-inset ring-ok'
  if (movable) return 'bg-surface-raise-strong ring-1 ring-inset ring-info/60 hover:bg-info-soft'
  return recent ? 'bg-accent-soft' : 'bg-surface-raise-strong'
}

function BoardGrid({
  state,
  picked,
  moves,
  t,
  onPick,
}: {
  state: CheckersState
  picked: number[]
  moves: Move[]
  t: Translate
  onPick: (square: number) => void
}) {
  const open = moves.filter((move) => startsWith(move, picked))
  const targets = new Set(picked.length > 0 ? open.map((move) => move.path[picked.length]) : [])
  const movable = new Set(moves.map((move) => move.path[0]))
  // A chain is played jump by jump: the piece waits on the square already reached.
  const origin = picked[0]
  const standing = picked.length > 1 ? picked.at(-1) : undefined
  return (
    <fieldset
      aria-label={t('settings.gamerCompanion.checkers.boardLabel')}
      className="m-0 grid aspect-square w-full max-w-md grid-cols-8 overflow-hidden rounded-xl border-2 border-border-strong p-0 shadow-2xl"
    >
      {SQUARES.map((square) => {
        if (!isDarkSquare(square)) return <span key={square} aria-hidden="true" className="bg-bg-surface" />
        const piece = square === standing && origin !== undefined ? state.board[origin] : state.board[square]
        const isTarget = targets.has(square)
        const isMovable = movable.has(square)
        const position = { row: Math.floor(square / 8) + 1, column: (square % 8) + 1 }
        return (
          <button
            key={square}
            type="button"
            disabled={!isTarget && !isMovable}
            aria-pressed={picked.includes(square)}
            aria-label={`${t('settings.gamerCompanion.checkers.squareLabel', position)}: ${pieceLabel(piece, t)}`}
            onClick={() => onPick(square)}
            className={`flex aspect-square items-center justify-center transition focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${squareTone({ picked: picked.includes(square), target: isTarget, movable: isMovable, recent: state.lastMove?.path.includes(square) ?? false })}`}
          >
            {piece && <PieceDisc piece={piece} ghost={standing !== undefined && square === origin} />}
          </button>
        )
      })}
    </fieldset>
  )
}

function statusText(state: CheckersState, moves: Move[], t: Translate): string {
  if (state.winner === 'draw') return t('settings.gamerCompanion.checkers.draw')
  if (state.winner === 'user') return t('settings.gamerCompanion.truco.matchWinUser')
  if (state.winner === 'mika') return t('settings.gamerCompanion.truco.matchWinMika')
  if (state.turn === 'mika') return t('settings.gamerCompanion.truco.turnMika')
  const mustCapture = (moves[0]?.captured.length ?? 0) > 0
  return t(mustCapture ? 'settings.gamerCompanion.checkers.mustCapture' : 'settings.gamerCompanion.truco.turnYou')
}

/** Mika's lines for each move, and the end of the match for her to comment with the real score. */
function useCheckersTalk(rpc: GameRpc, state: CheckersState, t: Translate) {
  const { status, line, react } = useMiniGameLines(
    rpc,
    'checkers',
    '',
    t('settings.gamerCompanion.truco.tauntsUnavailable'),
  )
  const prevRef = useRef(state)
  useEffect(() => {
    const prev = prevRef.current
    prevRef.current = state
    const score = scoreOf(state)
    const beat = checkersBeat(prev, state)
    if (beat) react({ beat, score })
    if (!state.winner || prev.winner) return
    const result = ({ user: 'win', mika: 'lose', draw: 'draw' } as const)[state.winner]
    void submitMiniGameResult(rpc, { game: 'checkers', result, score, matchOver: true }, (err) =>
      notifyGameError(err, t('settings.gamerCompanion.widget.miniGame.resultFailed')),
    )
  }, [rpc, state, t, react])
  const isUserTurn = state.turn === 'user' && !state.winner
  useSlowPlayer(isUserTurn ? state : null, () => react({ beat: 'userSlow', score: scoreOf(state) }))
  return { status, line }
}

export const CheckersBoard = memo(function CheckersBoard({ rpc, level }: { rpc: GameRpc; level: MiniGameLevel }) {
  const { t } = useI18n()
  const [state, setState] = useState(startCheckers)
  const [picked, setPicked] = useState<number[]>([])
  const { status, line } = useCheckersTalk(rpc, state, t)
  const moves = state.turn === 'user' && !state.winner ? legalMoves(state.board, 'user') : []
  const score = scoreOf(state)
  const playTool = useTableTool(rpc)

  useEffect(() => {
    if (state.turn !== 'mika' || state.winner) return
    const timer = setTimeout(() => {
      const move = chooseMikaMove(state.board, Math.random, level)
      if (!move) return
      playTool(state.board[move.path[0]]?.king ? 'king' : 'checker')
      setState(applyMove(state, move))
    }, MIKA_THINKING_MS)
    return () => clearTimeout(timer)
  }, [state, level, playTool])

  const handlePick = (square: number) => {
    const path = [...picked, square]
    const open = picked.length > 0 ? moves.filter((move) => startsWith(move, path)) : []
    if (open.length === 0) {
      setPicked(square === picked[0] ? [] : [square])
      return
    }
    const done = open.find((move) => move.path.length === path.length)
    setPicked(done ? [] : path)
    if (done) setState(applyMove(state, done))
  }
  const restart = useCallback(() => {
    setPicked([])
    setState(startCheckers())
  }, [])

  return (
    <div className="flex min-h-0 w-full flex-1 flex-col items-center gap-3 rounded-2xl border border-border-subtle bg-gradient-to-b from-bg-surface to-bg-deep p-4 text-text-main select-none">
      <div className="flex items-center gap-3 rounded-xl border border-border-subtle bg-surface-raise px-4 py-2 text-caption font-bold tabular-nums">
        <span className="text-info">
          {t('settings.gamerCompanion.truco.scoreYouLabel')} {score.user}
        </span>
        <span className="text-text-muted">x</span>
        <span className="text-accent">
          {score.mika} {t('settings.gamerCompanion.truco.scoreMikaLabel')}
        </span>
      </div>
      <MikaLinesStatus status={status} />
      <MikaBubble line={line} />
      <BoardGrid state={state} picked={picked} moves={moves} t={t} onPick={handlePick} />
      <p role="status" className="text-center text-caption font-bold text-text-muted">
        {statusText(state, moves, t)}
      </p>
      {state.winner && (
        <button
          type="button"
          onClick={restart}
          className="rounded-xl border border-info-rim bg-info-soft px-5 py-2 text-xs font-semibold text-info transition hover:bg-info/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          {t('settings.gamerCompanion.truco.rematchButton')}
        </button>
      )}
    </div>
  )
})
