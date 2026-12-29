import type { IntegrationsView } from '@mika/sdk/contracts'
import { AuroraField, GlassCard, GlassToggle } from '@mika/sdk-ui/settings'
import { Plus, Send, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { BTN, MONO_CHIP } from '../../../features/mcp/renderer/mcp-ui'
import { useI18n } from '../../src/hooks/useI18n'
import type { useIntegrations } from './use-integrations'

type Props = { view: IntegrationsView; run: ReturnType<typeof useIntegrations>['run']; busy: boolean }
type Event = 'notification' | 'assistant.message'
const EVENTS: Event[] = ['notification', 'assistant.message']

export function WebhooksSection({ view, run, busy }: Props) {
  const { t } = useI18n()
  const [url, setUrl] = useState('')
  const [events, setEvents] = useState<Event[]>(['notification'])
  const [secret, setSecret] = useState<string | null>(null)
  const [tested, setTested] = useState<string | null>(null)
  const add = async () => {
    const next = await run({ action: 'add-webhook', url: url.trim(), events })
    if (next?.secret) {
      setSecret(next.secret)
      setUrl('')
    }
  }
  const toggle = (event: Event, on: boolean) =>
    setEvents((list) => (on ? [...list, event] : list.filter((e) => e !== event)))
  return (
    <GlassCard hover={false}>
      <h4 className="text-sm font-bold uppercase tracking-[0.12em] text-text-main">
        {t('settings.integrations.webhooks.title')}
      </h4>
      <p className="mt-1 text-caption text-text-muted">{t('settings.integrations.webhooks.description')}</p>
      <ul className="mm-stagger mt-3 space-y-2">
        {view.webhooks.map((hook) => (
          <li key={hook.id} className="flex flex-wrap items-center gap-2">
            <code className={`min-w-0 flex-1 truncate ${MONO_CHIP}`}>{hook.url}</code>
            <span className="text-caption text-text-subtle">{hook.events.join(', ')}</span>
            <button
              type="button"
              className={BTN.ghost}
              disabled={busy}
              onClick={() =>
                void run({ action: 'test-webhook', id: hook.id }).then((r) => setTested(r ? hook.id : null))
              }
            >
              <Send size={13} aria-hidden="true" />
              {t(tested === hook.id ? 'settings.integrations.webhooks.sent' : 'settings.integrations.webhooks.test')}
            </button>
            <button
              type="button"
              className={BTN.icon}
              disabled={busy}
              aria-label={t('settings.integrations.webhooks.remove')}
              onClick={() => void run({ action: 'remove-webhook', id: hook.id })}
            >
              <Trash2 size={14} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-3 space-y-2">
        <AuroraField
          label={t('settings.integrations.webhooks.url')}
          type="url"
          value={url}
          onChange={setUrl}
          placeholder="https://"
        />
        <div className="grid gap-2 sm:grid-cols-2">
          {EVENTS.map((event) => (
            <GlassToggle
              key={event}
              label={
                event === 'notification'
                  ? t('settings.integrations.webhooks.event.notification')
                  : t('settings.integrations.webhooks.event.assistant')
              }
              value={events.includes(event)}
              onChange={(on) => toggle(event, on)}
            />
          ))}
        </div>
        <button
          type="button"
          className={BTN.primary}
          disabled={busy || !url.trim() || events.length === 0}
          onClick={() => void add()}
        >
          <Plus size={13} aria-hidden="true" />
          {t('settings.integrations.webhooks.add')}
        </button>
      </div>
      {secret && (
        <p className="mt-3 break-all text-caption text-text-main" role="status">
          {t('settings.integrations.webhooks.secret')} <code className={MONO_CHIP}>{secret}</code>
        </p>
      )}
    </GlassCard>
  )
}
