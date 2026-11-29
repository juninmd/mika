import type { ReactNode } from 'react'

interface InfoRowProps {
  label: string
  value: string | ReactNode
  mono?: boolean
}

export function InfoRow({ label, value, mono = false }: InfoRowProps) {
  return (
    <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
      <span className="text-caption font-semibold text-text-muted">{label}</span>
      <span className={`text-caption text-text-main ${mono ? 'tabular-nums' : ''}`}>{value}</span>
    </div>
  )
}
