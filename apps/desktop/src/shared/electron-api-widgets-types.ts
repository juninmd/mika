import type { WidgetsBatch } from '@mika/sdk/contracts'

/** `callMcpTool` on a card of an MCP server; `target` is where its answer goes in the data of the card. */
export type WidgetToolCall = {
  surfaceId: string
  name: string
  arguments: Record<string, unknown>
  target?: string
  data?: Record<string, unknown>
}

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
  /** A pinned card stays until unpinned, even when its time runs out or new cards arrive. */
  pinWidget: (surfaceId: string, pinned: boolean) => Promise<void>
  /** An A2UI renderer-to-agent message (`action` or `error`), with what is filled in on a server's card. */
  sendWidgetMessage: (message: Record<string, unknown>, data?: Record<string, unknown>) => Promise<void>
  /** What is now filled in on a card of an MCP server. */
  keepWidgetData: (surfaceId: string, data: Record<string, unknown>) => Promise<void>
  callWidgetTool: (call: WidgetToolCall) => Promise<void>
  openWidgetUrl: (url: string) => Promise<void>
  /** A picture the app fetched for a card, as a data URL; `null` when it is no longer kept. */
  getWidgetPicture: (address: string) => Promise<string | null>
  /** Main window: the user answered on a card Mika composed. */
  onWidgetReply: (callback: (payload: { text: string }) => void) => () => void
}
