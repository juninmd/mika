import { Bot, Folder, GitPullRequest, History, type LucideIcon } from 'lucide-react'
import { useI18n } from '../hooks/useI18n'

const textOf = (value: unknown) => (typeof value === 'string' ? value.trim() : '')

function Fact({ icon: Icon, label, children }: { icon: LucideIcon; label?: string; children: string }) {
  return (
    <li className="flex items-start gap-2">
      <Icon size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
      {label && <span className="sr-only">{label}: </span>}
      <span className="min-w-0 break-words">{children}</span>
    </li>
  )
}

/** What a yes hands over: the task and the folder are the decision, so they are never behind "details". */
export function DelegateSummary({ args }: { args: Record<string, unknown> }) {
  const { t } = useI18n()
  const folder = textOf(args.cwd)
  const agent = textOf(args.agent)
  const continues = Boolean(textOf(args.continueTaskId))
  return (
    <div className="mb-4 space-y-3 text-sm text-text-main">
      <p className="leading-relaxed">{t('shell.approval.delegate')}</p>
      <blockquote className="max-h-40 overflow-y-auto whitespace-pre-wrap break-words rounded-lg border border-border-subtle bg-surface-sunken px-3 py-2 leading-relaxed">
        {textOf(args.task)}
      </blockquote>
      <ul className="space-y-1.5 text-caption text-text-muted">
        {continues && <Fact icon={History}>{t('shell.approval.delegateContinues')}</Fact>}
        {folder && (
          <Fact icon={Folder} label={t('shell.approval.delegateFolder')}>
            {folder}
          </Fact>
        )}
        {agent && (
          <Fact icon={Bot} label={t('shell.approval.delegateAgent')}>
            {agent}
          </Fact>
        )}
        {args.openPr === true && <Fact icon={GitPullRequest}>{t('shell.approval.delegatePr')}</Fact>}
      </ul>
    </div>
  )
}
