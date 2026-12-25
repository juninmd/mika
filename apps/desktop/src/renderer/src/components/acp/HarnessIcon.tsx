import { Bot } from 'lucide-react'

/** Logos from the ACP registry (cdn.agentclientprotocol.com/registry), all drawn in `currentColor`. */
const LOGOS = import.meta.glob<string>('./harness-icons/*.svg', { eager: true, query: '?url', import: 'default' })

/** Users can rename an agent, so any word of its id or name may identify the harness; the id wins. */
export function harnessLogo(id: string, name = ''): string | null {
  const words = `${id} ${name}`.toLowerCase().split(/[^a-z0-9]+/)
  for (const word of words) {
    const logo = LOGOS[`./harness-icons/${word}.svg`]
    if (logo) return logo
  }
  return null
}

type Props = { id?: string; name?: string | null; size?: number; className?: string }

/** Decorative: the agent name is always written next to it. */
export function HarnessIcon({ id = '', name, size = 14, className = '' }: Props) {
  const logo = harnessLogo(id, name ?? '')
  if (!logo) return <Bot size={size} className={`shrink-0 ${className}`} aria-hidden="true" />
  return (
    <span
      aria-hidden="true"
      data-harness-logo=""
      className={`inline-block shrink-0 bg-current ${className}`}
      style={{ width: size, height: size, mask: `url("${logo}") center / contain no-repeat` }}
    />
  )
}
