import type { ReactNode } from 'react'

type IconButtonProps = { label: string; onClick: () => void; disabled?: boolean; children: ReactNode }

export function IconButton({ label, onClick, disabled, children }: IconButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="flex size-9 shrink-0 items-center justify-center rounded-full border border-border-subtle bg-surface-raise text-text-main transition-colors hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-40"
    >
      {children}
    </button>
  )
}
