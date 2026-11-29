import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

interface PageHeroProps {
  /** Kept for callers; the workspace header opens on the title, so the icon tile is not drawn. */
  icon?: LucideIcon | ReactNode
  title: string
  /** Kept for callers; sections open directly on the heading, with no eyebrow above it. */
  eyebrow?: string
  pills?: ReactNode
  description?: ReactNode
  note?: ReactNode
  leading?: ReactNode
  actions?: ReactNode
  /** Secondary facts (stat tiles) render as one plain row under the title, never beside it. */
  aside?: ReactNode
  children?: ReactNode
  headingId?: string
  className?: string
}

/** Workspace page header: the title and one line of context, then straight into the content. */
export function PageHero({
  title,
  pills,
  description,
  note,
  leading,
  actions,
  aside,
  children,
  headingId,
  className = '',
}: PageHeroProps) {
  return (
    <header className={`flex flex-col gap-4 border-b border-border-subtle pb-6 ${className}`}>
      <div className="flex flex-wrap items-start gap-4">
        {leading}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-3">
            <h2
              id={headingId}
              className="font-display text-[1.75rem] font-semibold leading-tight tracking-[-0.02em] text-text-main"
            >
              {title}
            </h2>
            {pills}
          </div>
          {description && <p className="mt-1.5 max-w-[65ch] text-sm text-text-muted">{description}</p>}
          {note && <div className="mt-2 max-w-[65ch] text-caption text-text-subtle">{note}</div>}
        </div>
        {actions && <div className="flex shrink-0 flex-wrap items-center gap-3">{actions}</div>}
      </div>
      {aside && (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(160px,1fr))] divide-x divide-border-subtle *:px-4 *:first:pl-0">
          {aside}
        </div>
      )}
      {children}
    </header>
  )
}
