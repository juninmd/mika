import { AuroraField } from '@mika/sdk-ui/settings'
import type { RefObject, SyntheticEvent } from 'react'
import { useI18n } from '../../hooks/useI18n'
import type { EmotePages } from './use-emote-pages'

interface EmoteFinderProps {
  pages: EmotePages
  searchRef: RefObject<HTMLDivElement | null>
  /** The last star was refused: the favourites page has no slice left. */
  isFull: boolean
}

function PageTabs({ pages }: { pages: EmotePages }) {
  return (
    <div className="flex flex-wrap justify-center gap-0.5">
      {pages.titles.map((title, index) => (
        <button
          key={title}
          type="button"
          aria-current={pages.page === index ? 'page' : undefined}
          data-testid={`emote-tab-${index}`}
          onClick={() => pages.goTo(index)}
          className={`rounded-full px-2.5 py-1 text-micro font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${
            pages.page === index ? 'bg-accent text-bg-surface' : 'text-text-muted hover:text-text-main'
          }`}
        >
          {title}
        </button>
      ))}
    </div>
  )
}

function useStatusLine({ emotes, isSearching }: EmotePages, isFull: boolean): string {
  const { t } = useI18n()
  if (isFull) return t('shell.emotes.favoritesFull')
  if (emotes.length > 0) return t('shell.emotes.hint')
  return isSearching ? t('shell.emotes.noResults') : t('shell.emotes.mineEmpty')
}

/** Under the wheel: every page one click away, a search by name and one line of help. */
export function EmoteFinder({ pages, searchRef, isFull }: EmoteFinderProps) {
  const { t } = useI18n()
  const status = useStatusLine(pages, isFull)
  // The backdrop aims a slice at any pointer position and closes on a click outside the wheel.
  const keepFromWheel = (e: SyntheticEvent) => e.stopPropagation()
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: no interaction here, it only shields the controls inside
    <div
      role="presentation"
      onClick={keepFromWheel}
      onPointerMove={keepFromWheel}
      onContextMenu={keepFromWheel}
      className="flex w-[min(30rem,94cqw)] flex-col items-center gap-2 rounded-2xl border border-border-subtle bg-bg-surface/90 p-2"
    >
      <PageTabs pages={pages} />
      <div ref={searchRef} className="w-full">
        <AuroraField
          label={t('shell.emotes.search')}
          hideLabel
          type="search"
          value={pages.query}
          onChange={pages.setQuery}
          placeholder={`${t('shell.emotes.search')} ( / )`}
        />
      </div>
      <p aria-live="polite" className="text-center text-micro text-text-muted">
        {status}
      </p>
    </div>
  )
}
