import type { McpServerSummary } from '@mika/sdk/contracts'
import { LogIn, LogOut } from 'lucide-react'
import { useI18n } from '../../../renderer/src/hooks/useI18n'
import { BTN } from './mcp-ui'

type Props = { server: McpServerSummary; busy: boolean; onOAuth: (action: 'login' | 'logout') => void }

/** Entrar/Sair do OAuth de um servidor remoto. O login abre o navegador e espera o retorno. */
export function McpOAuthButton({ server, busy, onOAuth }: Props) {
  const { t } = useI18n()
  if (!server.url) return null
  const signedIn = server.oauthSignedIn === true
  const label = t(signedIn ? 'settings.mcp.oauth.logout' : 'settings.mcp.oauth.login', { name: server.name })
  return (
    <button
      type="button"
      className={BTN.ghost}
      onClick={() => onOAuth(signedIn ? 'logout' : 'login')}
      disabled={busy}
      aria-label={label}
      title={busy && !signedIn ? t('settings.mcp.oauth.waiting') : label}
      data-testid="mcp-oauth-button"
    >
      {signedIn ? <LogOut size={13} aria-hidden="true" /> : <LogIn size={13} aria-hidden="true" />}
      {t(signedIn ? 'settings.mcp.oauth.logoutShort' : 'settings.mcp.oauth.loginShort')}
    </button>
  )
}
