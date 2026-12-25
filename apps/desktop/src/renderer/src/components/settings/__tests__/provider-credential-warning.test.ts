import { describe, expect, it } from 'vitest'
import { keyFormatWarning } from '../ProviderCredentialFields'

const groq = {
  label: 'Groq',
  configPath: 'voice.groqApiKey',
  placeholder: '',
  type: 'password' as const,
  expectedPrefix: 'gsk_',
}
const warn = (value: string) => keyFormatWarning(groq as never, { voice: { groqApiKey: value } }, (key) => key)

describe('keyFormatWarning', () => {
  it('warns about a typed key with the wrong prefix', () => {
    expect(warn('sk-other-provider')).not.toBeNull()
    expect(warn('gsk_right')).toBeNull()
  })

  it('says nothing about a saved key, which only reaches the screen masked', () => {
    expect(warn('[REDACTED]')).toBeNull()
  })
})
