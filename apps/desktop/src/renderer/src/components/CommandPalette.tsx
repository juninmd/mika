import { toDisplayError } from '@mika/sdk-ui'
import { DURATION, SPRING } from '@mika/sdk-ui/settings'
import { AnimatePresence, motion } from 'framer-motion'
import { Search } from 'lucide-react'
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ToolCatalogItem } from '../../../shared/electron-api-types'
import { clearPersonCatalogRecallTarget, writePersonCatalogRecallTarget } from '../../../shared/person-catalog-recall'
import { useChatBubbles } from '../hooks/useChatBubbles'
import { useFocusTrap } from '../hooks/useFocusTrap'
import { useI18n } from '../hooks/useI18n'
import { isPaletteShortcut } from '../lib/keyboard-shortcuts'
import { layerStyle } from '../lib/layer-styles'
import { getElectronApi } from '../lib/shell-api'
import { useShortcutKey } from '../lib/shortcut-state'
import { useUIStore } from '../store/useUIStore'
import { CommandPaletteResults } from './CommandPaletteResults'
import { buildEffectItems, buildToolItems, groupPaletteItems } from './command-palette-items'
import {
  buildRecallGroups,
  EMPTY_RECALL_SOURCES,
  RECALL_MIN_QUERY,
  type RecallPerson,
  type RecallSources,
} from './command-palette-recall'
import { loadRecallSources } from './command-palette-recall-loader'
import { buildStaticItems } from './command-palette-static-items'

export const CommandPalette = memo(function CommandPalette({
  micEnabled,
  onScreenAsk,
}: {
  micEnabled: boolean
  onScreenAsk: () => void
}) {
  const { t } = useI18n()
  const { bubblesOn, toggleBubbles } = useChatBubbles()
  const keyOf = useShortcutKey()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [tools, setTools] = useState<ToolCatalogItem[]>([])
  const [toolError, setToolError] = useState<string | null>(null)
  const [isLoadingTools, setIsLoadingTools] = useState(false)
  const [recallSources, setRecallSources] = useState<RecallSources>(EMPTY_RECALL_SOURCES)
  const [isLoadingRecall, setIsLoadingRecall] = useState(false)
  const [selectedIdx, setSelectedIdx] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  const handleDialogTab = useFocusTrap(dialogRef)
  const eAPI = getElectronApi()
  const addNotification = useUIStore((s) => s.addNotification)
  const toggleOverlay = useUIStore((s) => s.toggleOverlay)
  const openHistoryAt = useUIStore((s) => s.openHistoryAt)
  const pinned = useUIStore((s) => s.pinned)
  const setPinned = useUIStore((s) => s.setPinned)

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isPaletteShortcut(e)) {
        e.preventDefault()
        if (open) {
          setOpen(false)
          return
        }
        setQuery('')
        setSelectedIdx(0)
        setToolError(null)
        setRecallSources(EMPTY_RECALL_SOURCES)
        setOpen(true)
        return
      }
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open])

  // Closing (Esc, backdrop, picking an item) hands focus back to what had it before the palette opened.
  useEffect(() => {
    if (!open) return
    const previous = document.activeElement
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus()
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    let cancelled = false
    setIsLoadingTools(true)
    setIsLoadingRecall(true)
    eAPI?.runtime
      ?.getTools()
      .then((r) => setTools(r.tools))
      .catch((err) => setToolError(toDisplayError(err, t('shell.palette.toolsLoadFailed'))))
      .finally(() => setIsLoadingTools(false))

    loadRecallSources(eAPI)
      .then((sources) => {
        if (!cancelled) setRecallSources(sources)
      })
      .finally(() => {
        if (!cancelled) setIsLoadingRecall(false)
      })

    requestAnimationFrame(() => inputRef.current?.focus())
    return () => {
      cancelled = true
    }
  }, [open, eAPI, t])

  useEffect(() => {
    if (!open) return
    const container = listRef.current
    if (!container) return
    const selectedElement = container.querySelector('[data-selected="true"]') as HTMLElement
    if (selectedElement && selectedIdx >= 0) {
      selectedElement.scrollIntoView({
        block: 'nearest',
        behavior: 'smooth',
      })
    }
  }, [selectedIdx, open])

  const close = useCallback(() => setOpen(false), [])

  const openRecallHistory = useCallback(
    (search: string, messageId?: string, sessionId?: string) => {
      close()
      openHistoryAt(search, messageId, sessionId)
    },
    [close, openHistoryAt],
  )

  const openRecallPerson = useCallback(
    (person: RecallPerson) => {
      close()
      writePersonCatalogRecallTarget({ personId: person.id, query: person.primaryName })
      const open = eAPI?.shell?.pluginViews?.open({ pluginId: 'mika.person-catalog', viewId: 'person-catalog.listing' })
      if (!open) {
        clearPersonCatalogRecallTarget()
        return
      }
      open.catch((err: unknown) => {
        clearPersonCatalogRecallTarget()
        addNotification(
          'error',
          toDisplayError(err, t('settings.personCatalog.panel.openCatalogError')),
          'person-catalog',
        )
      })
    },
    [addNotification, close, eAPI, t],
  )

  const { grouped, flat } = useMemo(() => {
    const deps = { t, eAPI, close, addNotification }
    const staticItems = buildStaticItems({
      ...deps,
      toggleOverlay,
      pinned,
      setPinned,
      micEnabled,
      bubblesOn,
      toggleBubbles,
      onScreenAsk,
      keyOf,
    })
    const toolItems = buildToolItems(tools, deps)
    const effectItems = buildEffectItems(tools, deps)

    const allItems = [...staticItems, ...effectItems, ...toolItems]
    const recallGroups = buildRecallGroups(recallSources, query, {
      t,
      onOpenHistory: openRecallHistory,
      onOpenPerson: openRecallPerson,
    })

    return groupPaletteItems(allItems, query, t, recallGroups)
  }, [
    query,
    tools,
    eAPI,
    close,
    addNotification,
    toggleOverlay,
    t,
    setPinned,
    pinned,
    keyOf,
    micEnabled,
    bubblesOn,
    toggleBubbles,
    onScreenAsk,
    recallSources,
    openRecallHistory,
    openRecallPerson,
  ])

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setSelectedIdx((i) => Math.min(i + 1, flat.length - 1))
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        setSelectedIdx((i) => Math.max(i - 1, 0))
      } else if (e.key === 'Home') {
        e.preventDefault()
        setSelectedIdx(0)
      } else if (e.key === 'End') {
        e.preventDefault()
        setSelectedIdx(Math.max(0, flat.length - 1))
      } else if (e.key === 'Enter' && flat[selectedIdx]) {
        flat[selectedIdx].onSelect()
      }
    },
    [flat, selectedIdx],
  )

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            className="fixed inset-0 bg-black/40 backdrop-blur-sm"
            style={layerStyle('overlay')}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: DURATION.fast }}
            onClick={close}
            aria-hidden="true"
          />

          <motion.div
            ref={dialogRef}
            role="dialog"
            aria-label={t('shell.palette.label')}
            aria-modal="true"
            className="fixed left-1/2 top-[18%] w-[min(92cqw,34rem)] -translate-x-1/2"
            style={{ zIndex: 'calc(var(--layer-overlay) + 1)' }}
            initial={{ opacity: 0, y: -14, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.97 }}
            transition={SPRING.soft}
            onKeyDown={handleDialogTab}
          >
            <div className="overflow-hidden rounded-2xl border border-border-subtle bg-popover shadow-[0_24px_80px_rgba(0,0,0,0.7)]">
              <div className="flex items-center gap-3 border-b border-border-subtle px-4 py-3.5 transition-colors focus-within:border-accent-rim">
                <Search size={14} className="shrink-0 text-text-muted" aria-hidden="true" />
                <input
                  ref={inputRef}
                  type="text"
                  placeholder={t('shell.palette.placeholder')}
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value)
                    setSelectedIdx(0)
                  }}
                  onKeyDown={handleKeyDown}
                  className="flex-1 bg-transparent text-[13px] text-text-main placeholder:text-text-muted outline-none"
                  aria-label={t('shell.palette.searchLabel')}
                />
                <kbd className="rounded border border-border-subtle bg-surface-raise px-1.5 py-0.5 tabular-nums text-caption text-text-muted">
                  ESC
                </kbd>
              </div>

              <CommandPaletteResults
                listRef={listRef}
                t={t}
                flat={flat}
                grouped={grouped}
                query={query}
                selectedIdx={selectedIdx}
                isLoadingTools={isLoadingTools}
                isLoadingRecall={isLoadingRecall && query.trim().length >= RECALL_MIN_QUERY}
                toolError={toolError}
                onRetry={() => {
                  setToolError(null)
                  eAPI?.runtime
                    ?.getTools()
                    .then((r) => setTools(r.tools))
                    .catch((err) => setToolError(toDisplayError(err, t('shell.palette.toolsLoadFailed'))))
                }}
              />

              <div
                className="border-t border-border-subtle px-4 py-2 text-caption font-medium text-text-muted flex items-center gap-2"
                aria-hidden="true"
              >
                <span>↑↓ {t('shell.settingsPalette.nav')}</span>
                <span>·</span>
                <span>Enter {t('shell.settingsPalette.open')}</span>
                <span>·</span>
                <span>Esc {t('shell.settingsPalette.esc')}</span>
              </div>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  )
})
