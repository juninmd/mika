interface SectionDividerProps {
  label?: string
}

export function SectionDivider({ label }: SectionDividerProps) {
  if (!label) {
    return <div className="border-t border-border-subtle my-4" />
  }

  return (
    <div className="my-5 flex items-center gap-3">
      <h4 className="text-caption font-semibold text-text-main">{label}</h4>
      <div className="flex-1 border-t border-border-subtle" />
    </div>
  )
}
