import { useEffect, useState } from 'react'
import { getElectronApi } from '../../lib/shell-api'

/** Written by the backend for a picture it fetched itself (`modules/widgets/pictures.rs`). */
const FETCHED = 'mika-picture:'

type Picture = { state: 'loading' } | { state: 'missing' } | { state: 'ready'; src: string }

/**
 * What to draw for an address on a card. Only what came inside the message or was fetched by the app: the
 * address of a remote one was chosen by the model, maybe out of an e-mail, and loading it would tell its
 * sender the message was read (the app's CSP blocks it too).
 */
export function usePicture(address: string): Picture {
  const [fetched, setFetched] = useState<{ address: string; src: string | null } | null>(null)
  const isFetched = address.startsWith(FETCHED)
  useEffect(() => {
    if (!isFetched) return
    let gone = false
    const show = (src: string | null) => {
      if (!gone) setFetched({ address, src })
    }
    getElectronApi()
      .runtime.getWidgetPicture(address)
      .then(show, () => show(null))
    return () => {
      gone = true
    }
  }, [address, isFetched])
  if (address.startsWith('data:image/')) return { state: 'ready', src: address }
  if (!isFetched) return { state: 'missing' }
  if (fetched?.address !== address) return { state: 'loading' }
  return fetched.src ? { state: 'ready', src: fetched.src } : { state: 'missing' }
}
