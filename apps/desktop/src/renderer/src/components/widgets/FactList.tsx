import { fieldText, listOf } from './widget-data'

export function FactList({ items }: { items: unknown }) {
  return (
    <dl className="min-w-0 divide-y divide-border-subtle">
      {listOf(items).map((item, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: the position is the identity, two facts may read the same
        <div key={index} className="flex items-baseline justify-between gap-4 py-1.5">
          <dt className="min-w-0 text-caption text-text-muted">{fieldText(item, 'label')}</dt>
          <dd className="max-w-[65%] shrink-0 break-words text-right text-[13px] text-text-main">
            {fieldText(item, 'value')}
          </dd>
        </div>
      ))}
    </dl>
  )
}
