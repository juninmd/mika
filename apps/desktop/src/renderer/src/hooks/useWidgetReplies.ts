import { useEffect, useRef } from 'react'
import { getElectronApi } from '../lib/shell-api'

/** A button of a desktop card answers for the user: it goes through the chat like anything they type. */
export function useWidgetReplies(sendMessage: (text: string) => unknown): void {
  const send = useRef(sendMessage)
  send.current = sendMessage
  useEffect(() => getElectronApi().runtime.onWidgetReply(({ text }) => void send.current(text)), [])
}
