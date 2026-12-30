import type { SelfieRequest } from '@mika/sdk/contracts'

/** Photos of Mika. The main window takes them; any window of the owner may look at one. */
export type SelfieRuntimeApi = {
  onSelfieRequest: (callback: (request: SelfieRequest) => void) => () => void
  deliverSelfie: (id: string, photo: string) => Promise<void>
  failSelfie: (id: string, error: string) => Promise<void>
  /** The photo behind a `mika-selfie:` address, as a data URL; `null` when it is no longer kept. */
  getSelfie: (address: string) => Promise<string | null>
}
