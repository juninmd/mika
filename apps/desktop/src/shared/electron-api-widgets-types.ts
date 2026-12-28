import type { WidgetsBatch } from '@mika/sdk/contracts'

/** Desktop cards (A2UI). All but `onWidgetReply` answer only in the widgets window. */
export type WidgetsRuntimeApi = {
  /** Every card on the desktop now, as the messages that draw them. */
  getWidgets: () => Promise<WidgetsBatch>
  onWidgets: (callback: (batch: WidgetsBatch) => void) => () => void
  /** Height of the cards in CSS pixels. */
  resizeWidgets: (height: number) => Promise<void>
  dismissWidget: (surfaceId: string) => Promise<void>
  /** While the user reads a card (pointer or keyboard focus on it) it does not leave by itself. */
  holdWidget: (surfaceId: string, held: boolean) => Promise<void>
  /** An A2UI renderer-to-agent message (`action` or `error`). */
  sendWidgetMessage: (message: Record<string, unknown>) => Promise<void>
  openWidgetUrl: (url: string) => Promise<void>
  /** Main window: the user answered on a card Mika composed. */
  onWidgetReply: (callback: (payload: { text: string }) => void) => () => void
}
