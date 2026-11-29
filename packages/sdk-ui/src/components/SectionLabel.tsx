import type { LucideIcon } from 'lucide-react'
import type { CSSProperties, ReactNode } from 'react'

interface SectionLabelProps {
  children: ReactNode

  count?: number
  /** Ícone temático à esquerda — a mesma marca de 14px em todo cabeçalho trackeado. */
  icon?: LucideIcon
  className?: string
  style?: CSSProperties
}

/** Cabeçalho trackeado canônico (` `) de card e subgrupo. */
export function SectionLabel({ children, count, icon: Icon, className = '', style }: SectionLabelProps) {
  return (
    <p className={`flex items-center gap-2 text-caption font-semibold text-text-main ${className}`} style={style}>
      {Icon && <Icon size={14} className="shrink-0 text-text-muted" aria-hidden="true" />}
      {children}
      {count !== undefined && <span className="font-normal tabular-nums text-text-subtle">{count}</span>}
    </p>
  )
}
