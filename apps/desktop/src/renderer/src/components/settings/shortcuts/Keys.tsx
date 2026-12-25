/** A combination as `displayKey` writes it ("Ctrl+Shift+M"), one key cap per part. */
export function Keys({ combination, off = false }: { combination: string; off?: boolean }) {
  return (
    <span className={`flex shrink-0 items-center gap-1 ${off ? 'line-through opacity-50' : ''}`}>
      {combination.split('+').map((part) => (
        <kbd
          key={part}
          className="min-w-7 rounded-md border border-border-strong bg-bg-deep px-1.5 py-0.5 text-center tabular-nums text-caption font-bold text-text-main shadow-[inset_0_-2px_0_var(--border-subtle)]"
        >
          {part}
        </kbd>
      ))}
    </span>
  )
}
