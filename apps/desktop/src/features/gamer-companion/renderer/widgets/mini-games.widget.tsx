import type { AvatarTableTool } from '@mika/sdk/contracts'
import type { TranslationDict } from '@mika/sdk/i18n'
import { toDisplayError, usePluginContext } from '@mika/sdk-ui'
import { CircleDot, Crown, Grid3x3, Hand, type LucideIcon, Spade } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useI18n } from '../../../../renderer/src/hooks/useI18n'
import { unwrapRpcData } from '../../../../renderer/src/lib/plugin-rpc'
import { rendererLog } from '../../../../renderer/src/lib/renderer-logger'
import { CheckersBoard } from './CheckersBoard'
import { MikaBubble, MikaLinesStatus } from './mini-game-bubble'
import { type IframeMessage, readIframeMessage } from './mini-game-iframe'
import {
  hasLevels,
  MINI_GAME_LEVELS,
  type MiniGameLevel,
  readMiniGameLevel,
  storeMiniGameLevel,
} from './mini-game-level'
import type { MiniGameId } from './mini-game-lines'
import { submitMiniGameResult } from './mini-game-result'
import { MiniGameRivalry, useMiniGameRivalry } from './mini-game-rivalry'
import { readRootThemeVar, withGameTheme } from './mini-game-theme'
import { TrucoBoard } from './TrucoBoard'
import type { TrucoGameState } from './truco-engine'
import { type GameRpc, notifyGameError, useMiniGameLines } from './use-mini-game-lines'
import { useTableTool } from './use-table-tool'

type MiniGamePayload =
  | { kind?: 'html'; html: string; message: string }
  | { kind: 'json'; game: 'truco'; state: TrucoGameState; message: string }
  | { kind: 'json'; game: 'checkers'; message: string }

type RequestedGame = { game: MiniGameId | null }

type LoadedGame = { html: string | null; trucoState: TrucoGameState | null }

const EMPTY_GAME: LoadedGame = { html: null, trucoState: null }

function readGamePayload(payload: MiniGamePayload | undefined): LoadedGame | null {
  if (!payload) return null
  if ('state' in payload && payload.kind === 'json') return { html: null, trucoState: payload.state }
  if (payload.kind === 'json') return EMPTY_GAME
  if ('html' in payload) return { html: payload.html, trucoState: null }
  return null
}

// Pong e Truco são nomes próprios de jogo, sem tradução; os outros descrevem a mecânica.
const GAMES: ReadonlyArray<{ id: MiniGameId; labelKey: keyof TranslationDict; icon: LucideIcon }> = [
  { id: 'jokenpo', labelKey: 'settings.gamerCompanion.widget.miniGames.game.jokenpo', icon: Hand },
  { id: 'tictactoe', labelKey: 'settings.gamerCompanion.widget.miniGames.game.tictactoe', icon: Grid3x3 },
  { id: 'pong', labelKey: 'settings.gamerCompanion.widget.miniGames.game.pong', icon: CircleDot },
  { id: 'truco', labelKey: 'settings.gamerCompanion.widget.miniGames.game.truco', icon: Spade },
  { id: 'checkers', labelKey: 'settings.gamerCompanion.widget.miniGames.game.checkers', icon: Crown },
]

/** What stays in her hand while the game is open. */
const GAME_TOOLS: Partial<Record<MiniGameId, AvatarTableTool>> = { tictactoe: 'pen', pong: 'racket' }

/** Her avatar throws the same sign as the game; without it the match goes on. */
function showSign(rpc: GameRpc, sign: NonNullable<IframeMessage['sign']>) {
  rpc.call('mini-game:sign', { sign }).catch((err) => rendererLog.warn('[MiniGame] sign not shown:', err))
}

/** Jokenpo, tic-tac-toe and pong run in a sandboxed iframe and post what happens in the match. */
type IframeGameProps = { game: MiniGameId; html: string; level: MiniGameLevel; rpc: GameRpc }

function IframeGame({ game, html, level, rpc }: IframeGameProps) {
  const { t } = useI18n()
  const iframeRef = useRef<HTMLIFrameElement>(null)
  const themedHtml = useMemo(() => withGameTheme(html, readRootThemeVar), [html])
  const { status, line, react } = useMiniGameLines(rpc, game, '', t('settings.gamerCompanion.truco.tauntsUnavailable'))
  const tool = GAME_TOOLS[game] ?? null
  const playTool = useTableTool(rpc, tool)

  const tell = useCallback(
    ({ result, beat, score }: IframeMessage) => {
      const spoken = beat ? react({ beat, score }) : false
      if (!result) return
      void submitMiniGameResult(rpc, { game, result, score, spoken }, (err) =>
        notifyGameError(err, t('settings.gamerCompanion.widget.miniGame.resultFailed')),
      )
    },
    [game, rpc, t, react],
  )

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== iframeRef.current?.contentWindow) return
      const message = readIframeMessage(event.data)
      if (message?.game !== game) return
      if (message.moved && tool) playTool(tool)
      if (message.sign) showSign(rpc, message.sign)
      tell(message)
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [game, rpc, tool, playTool, tell])

  // The sandboxed page has an opaque origin, so `*` is the only target that reaches it.
  const sendLevel = useCallback(() => iframeRef.current?.contentWindow?.postMessage({ level }, '*'), [level])
  useEffect(sendLevel, [sendLevel])

  return (
    <>
      <MikaLinesStatus status={status} />
      <MikaBubble line={line} />
      <iframe
        ref={iframeRef}
        title={t('settings.gamerCompanion.widget.miniGame.iframeTitle', { game })}
        sandbox="allow-scripts"
        srcDoc={themedHtml}
        onLoad={sendLevel}
        className="min-h-0 w-full flex-1 rounded-xl border border-border-subtle bg-bg-deep"
      />
    </>
  )
}

/** Changes how Mika plays from her next move on, without restarting the match. */
function LevelPicker({ level, onPick }: { level: MiniGameLevel; onPick: (level: MiniGameLevel) => void }) {
  const { t } = useI18n()
  return (
    <fieldset className="flex items-center gap-1 text-micro font-semibold">
      <legend className="float-left mr-1 text-text-muted">{t('settings.gamerCompanion.widget.miniGames.level')}</legend>
      {MINI_GAME_LEVELS.map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={option === level}
          onClick={() => onPick(option)}
          className={`rounded-lg border px-2.5 py-1 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${
            option === level
              ? 'border-accent-rim bg-accent-soft text-accent'
              : 'border-border-subtle bg-surface-raise text-text-muted hover:bg-surface-raise-strong hover:text-text-main'
          }`}
        >
          {t(`settings.gamerCompanion.widget.miniGames.level.${option}`)}
        </button>
      ))}
    </fieldset>
  )
}

export function MiniGamesWidget() {
  const { t } = useI18n()
  const { api } = usePluginContext()
  const [activeGame, setActiveGame] = useState<MiniGameId | null>(null)
  const [loadedGame, setLoadedGame] = useState<LoadedGame>(EMPTY_GAME)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [level, setLevel] = useState(readMiniGameLevel)
  const { rpc, rivalry } = useMiniGameRivalry(api.rpc, activeGame)
  const requestIdRef = useRef(0)
  const loadingRef = useRef(false)

  const loadGame = useCallback(
    async (game: MiniGameId) => {
      const requestId = ++requestIdRef.current
      loadingRef.current = true
      setLoading(true)
      setError(null)
      setLoadedGame(EMPTY_GAME)
      let timeoutId: ReturnType<typeof setTimeout> | undefined
      try {
        const timeoutPromise = new Promise<never>(
          (_, reject) =>
            (timeoutId = setTimeout(
              () => reject(new Error(t('settings.gamerCompanion.widget.miniGame.timeout'))),
              6000,
            )),
        )
        const result = await Promise.race([api.rpc.call<unknown>('mini-game:payload', { game }), timeoutPromise])
        if (requestId !== requestIdRef.current) return
        const loaded = readGamePayload(unwrapRpcData<MiniGamePayload | undefined>(result))
        if (loaded) {
          setActiveGame(game)
          setLoadedGame(loaded)
        } else {
          setActiveGame(null)
          setError(t('settings.gamerCompanion.widget.miniGame.loadFailed'))
        }
      } catch (err) {
        if (requestId !== requestIdRef.current) return
        setActiveGame(null)
        setError(toDisplayError(err, String(err)))
      } finally {
        if (timeoutId) clearTimeout(timeoutId)
        if (requestId === requestIdRef.current) {
          loadingRef.current = false
          setLoading(false)
        }
      }
    },
    [api, t],
  )

  useEffect(() => {
    let cancelled = false
    const openRequestedGame = async () => {
      if (loadingRef.current) return
      try {
        const requested = unwrapRpcData<RequestedGame | undefined>(await api.rpc.call<unknown>('mini-game:requested'))
        if (!cancelled && requested?.game) await loadGame(requested.game)
      } catch (err) {
        if (!cancelled) setError(toDisplayError(err, String(err)))
      }
    }
    void openRequestedGame()
    window.addEventListener('focus', openRequestedGame)
    return () => {
      cancelled = true
      window.removeEventListener('focus', openRequestedGame)
    }
  }, [api, loadGame])

  return (
    <div className="flex min-h-screen w-full flex-col p-4 sm:p-6">
      <section className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-3 rounded-2xl border border-border-subtle bg-bg-surface p-4">
        <p className="text-micro font-bold text-text-muted">{t('settings.gamerCompanion.widget.miniGames.title')}</p>

        <div className="flex flex-wrap gap-2">
          {GAMES.map((game) => (
            <button
              key={game.id}
              type="button"
              aria-pressed={activeGame === game.id}
              disabled={loading}
              onClick={() => void loadGame(game.id)}
              className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-caption font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-not-allowed disabled:opacity-50 ${
                activeGame === game.id && !loading
                  ? 'border-accent-rim bg-accent-soft text-accent'
                  : 'border-border-subtle bg-surface-raise text-text-muted hover:bg-surface-raise-strong hover:text-text-main'
              }`}
            >
              <game.icon aria-hidden="true" className="size-4" />
              {t(game.labelKey)}
            </button>
          ))}
        </div>

        {activeGame && hasLevels(activeGame) && !loading && (
          <LevelPicker
            level={level}
            onPick={(next) => {
              setLevel(next)
              storeMiniGameLevel(next)
            }}
          />
        )}
        {!loading && <MiniGameRivalry rivalry={rivalry} />}

        {loading && (
          <p className="animate-pulse text-xs text-text-muted" role="status">
            {t('settings.gamerCompanion.widget.miniGames.loading')}
          </p>
        )}

        {error && (
          <p role="alert" className="rounded-lg border border-danger-rim bg-danger-soft px-3 py-2 text-xs text-danger">
            {error}
          </p>
        )}

        {activeGame === 'truco' && loadedGame.trucoState && !loading && (
          <TrucoBoard initialState={loadedGame.trucoState} level={level} rpc={rpc} />
        )}

        {activeGame === 'checkers' && !loading && <CheckersBoard level={level} rpc={rpc} />}

        {loadedGame.html && activeGame && !loading && (
          <IframeGame key={activeGame} game={activeGame} html={loadedGame.html} level={level} rpc={rpc} />
        )}

        {!activeGame && !loading && !error && (
          <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-border-subtle p-6">
            <p className="max-w-xs text-center text-xs leading-relaxed text-text-muted">
              {t('settings.gamerCompanion.widget.miniGames.emptyState')}
            </p>
          </div>
        )}
      </section>
    </div>
  )
}
