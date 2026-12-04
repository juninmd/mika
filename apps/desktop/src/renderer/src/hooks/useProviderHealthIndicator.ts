import { useEffect, useState } from 'react'
import { subscribeProviderDown } from '../lib/provider-health-down'
import { getElectronApi } from '../lib/shell-api'

// Mirrors `ProviderHealthBanner` (Settings-only) so a circuit-open LLM provider is visible outside Settings too.
export function useProviderHealthIndicator(): boolean {
  const [providerDown, setProviderDown] = useState(false)

  useEffect(() => subscribeProviderDown(getElectronApi().runtime, setProviderDown), [])

  return providerDown
}
