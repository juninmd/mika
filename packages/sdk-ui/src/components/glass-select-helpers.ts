import { cn } from '../utils/cn'
import { matchesSearch } from '../utils/fold-search'
import { getByPath } from '../utils/get-by-path'

const PANEL_GAP = 6

const VIEWPORT_MARGIN = 8

export const LIST_MAX_HEIGHT = 240

export const ESTIMATED_PANEL_HEIGHT = 288

const MIN_LIST_HEIGHT = 120

export interface GlassSelectOption {
  label: string

  value: string

  description?: string

  icon?: React.ReactNode
}

export interface GlassSelectProps {
  label: string

  description?: string

  /** Modo ligado à config. Omita `configPath`/`config`/`onSave` e use `value`/`onChange` num formulário. */
  configPath?: string

  options: GlassSelectOption[]

  config?: Record<string, unknown>

  onSave?: (path: string, value: string) => Promise<void>

  value?: string

  onChange?: (value: string) => void

  /** Rótulo só para leitor de tela — filtros compactos numa barra de ferramentas. */
  hideLabel?: boolean

  /** Gatilho sem moldura, da largura do valor, para a barra de um composer. Implica rótulo oculto e dropdown. */
  compact?: boolean

  /** Id de texto externo que descreve o campo (erro/ajuda renderizados fora do controle). */
  describedBy?: string

  searchable?: boolean

  accentHue?: number

  disabled?: boolean

  /** `auto` (padrão): até {@link CARD_MAX_OPTIONS} opções viram cards; lista longa fica dropdown. */
  variant?: 'auto' | 'cards' | 'dropdown'
}

export const CARD_MAX_OPTIONS = 6

/**
 * Uma escolha curta como cards: todas as opções e suas descrições visíveis de uma vez, sem abrir
 * nada. Lista longa, pesquisável ou compacta de barra de ferramentas continua dropdown.
 */
export function rendersAsCards(props: GlassSelectProps): boolean {
  const { variant = 'auto', options, searchable, hideLabel, compact } = props
  if (compact) return false
  if (variant !== 'auto') return variant === 'cards'
  return !searchable && !hideLabel && options.length >= 2 && options.length <= CARD_MAX_OPTIONS
}

export type PanelPosition = { top: number; left: number; width: number; listMaxHeight: number }

/** Um gatilho compacto é estreito demais para ler as opções; a lista nunca fica menor que isto. */
export const COMPACT_PANEL_WIDTH = 220

export function computePosition(rect: DOMRect, panelHeight: number, minWidth = 0): PanelPosition {
  const panelWidth = Math.max(rect.width, minWidth)
  const spaceBelow = window.innerHeight - rect.bottom - PANEL_GAP - VIEWPORT_MARGIN
  const spaceAbove = rect.top - PANEL_GAP - VIEWPORT_MARGIN
  const flipUp = panelHeight > spaceBelow && spaceAbove > spaceBelow
  const available = Math.max(MIN_LIST_HEIGHT, flipUp ? spaceAbove : spaceBelow)
  const maxLeft = Math.max(VIEWPORT_MARGIN, window.innerWidth - panelWidth - VIEWPORT_MARGIN)
  const left = Math.max(VIEWPORT_MARGIN, Math.min(rect.left, maxLeft))
  const width = Math.min(panelWidth, window.innerWidth - VIEWPORT_MARGIN * 2)
  const top = flipUp
    ? Math.max(VIEWPORT_MARGIN, rect.top - PANEL_GAP - Math.min(panelHeight, available))
    : Math.min(rect.bottom + PANEL_GAP, window.innerHeight - Math.min(panelHeight, available) - VIEWPORT_MARGIN)

  return {
    left,
    width,
    top,
    listMaxHeight: Math.min(LIST_MAX_HEIGHT, Math.max(MIN_LIST_HEIGHT, available - 50)),
  }
}

export function readCurrentValue({ config, configPath, value }: GlassSelectProps): string {
  const raw = config && configPath ? getByPath(config, configPath) : value
  return raw != null ? String(raw) : ''
}

/** Descrição própria (quando presente) + id externo de ajuda/erro, na ordem lida pelo leitor de tela. */
export function selectDescribedBy(
  description: string | undefined,
  descriptionId: string,
  describedBy: string | undefined,
): string | undefined {
  return [description ? descriptionId : null, describedBy].filter(Boolean).join(' ') || undefined
}

export function containerClass(disabled: boolean): string {
  return cn('flex flex-col gap-2', disabled && 'opacity-50')
}

export function labelClass({ hideLabel, compact }: GlassSelectProps): string {
  return hideLabel || compact ? 'sr-only' : 'text-[13px] font-medium text-text-main'
}

export function chevronSize(compact = false): number {
  return compact ? 13 : 16
}

export function triggerClass(isOpen: boolean, compact = false): string {
  if (compact) {
    return cn(
      'flex max-w-56 items-center gap-1 rounded-lg px-2 py-1.5 text-caption text-text-muted transition hover:bg-surface-raise hover:text-text-main focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-not-allowed',
      isOpen && 'bg-surface-raise text-text-main',
    )
  }
  return cn(
    'flex w-full items-center justify-between rounded-lg border border-border-subtle bg-surface-raise px-3 py-2 text-caption text-text-main transition duration-200 hover:border-border-strong hover:bg-surface-raise-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/60 disabled:cursor-not-allowed',
    isOpen && 'border-[var(--accent)]/50 ring-2 ring-[var(--accent)]/40',
  )
}

export function nextIndexFor(key: string, current: number, lastIndex: number): number | null {
  if (key === 'ArrowDown') return current >= lastIndex ? 0 : current + 1
  if (key === 'ArrowUp') return current <= 0 ? lastIndex : current - 1
  if (key === 'Home') return 0
  if (key === 'End') return lastIndex
  return null
}

/** Home/End pertencem ao cursor do campo de busca quando ele tem foco; fora dele navegam a lista. */
export function yieldsKeyToTextField(key: string, targetTagName: string | undefined): boolean {
  return targetTagName === 'INPUT' && (key === 'Home' || key === 'End')
}

/** Mesma regra de filtro do painel: rótulo contém o texto de busca, ignorando caixa, acentos e espaço sobrando. */
export function filterOptions(options: GlassSelectOption[], search: string): GlassSelectOption[] {
  return options.filter((o) => matchesSearch(search, o.label))
}
