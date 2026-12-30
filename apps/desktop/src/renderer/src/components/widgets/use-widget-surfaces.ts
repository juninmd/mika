import type { SurfaceModel } from '@a2ui/web_core'
import { MessageProcessor } from '@a2ui/web_core/processing'
import type { WidgetLeaving, WidgetOrigin, WidgetsBatch } from '@mika/sdk/contracts'
import { getLocale } from '@mika/sdk/i18n'
import { useEffect, useState } from 'react'
import { rendererLog } from '../../lib/renderer-logger'
import { getElectronApi } from '../../lib/shell-api'
import { createServerCatalogs, createWidgetCatalog } from './widget-catalog'
import type { WidgetComponent } from './widget-component'

/** After the last key, long enough for a word and short enough to be there when the owner talks. */
const TYPING_PAUSE_MS = 300

export type WidgetSurface = SurfaceModel<WidgetComponent>

export type WidgetCard = { surface: WidgetSurface; leaving?: WidgetLeaving; origin?: WidgetOrigin; pinned?: boolean }

/** The cards on the desktop, oldest first, kept in step with the backend's board. */
export function useWidgetSurfaces(): WidgetCard[] {
  const [cards, setCards] = useState<WidgetCard[]>([])

  useEffect(() => {
    const { runtime } = getElectronApi()
    const failed = (what: string) => (error: unknown) => rendererLog.warn(`[widgets] ${what}`, error)
    const desktop = createWidgetCatalog(
      getLocale(),
      (url) => void runtime.openWidgetUrl(url).catch(failed('link refused')),
    )
    // Only for the cards of a server: the backend keeps it, and passes it on if the server asked.
    let origins: WidgetsBatch['origins'] = {}
    const filledIn = (id: unknown) =>
      typeof id === 'string' && origins[id]
        ? (processor.getSurface(id)?.dataModel.get('/') as Record<string, unknown> | undefined)
        : undefined
    const processor: MessageProcessor<WidgetComponent> = new MessageProcessor<WidgetComponent>(
      [
        desktop,
        ...createServerCatalogs(desktop, (call) =>
          runtime.callWidgetTool({ ...call, data: filledIn(call.surfaceId) }).catch(failed('call refused')),
        ),
      ],
      undefined,
      {
        version: '1.0',
        // Actions and drawing errors leave by the same door.
        unifiedOutbound: true,
        outboundListener: (message) => {
          const { action } = message as { action?: { surfaceId?: unknown } }
          return runtime.sendWidgetMessage({ ...message }, filledIn(action?.surfaceId)).catch(failed('message refused'))
        },
      },
    )
    // What is typed on the card of a server has to outlive this window and reach the server's next call.
    const followed = new WeakSet<WidgetSurface>()
    const pauses = new Map<string, ReturnType<typeof setTimeout>>()
    const followTyping = (surface: WidgetSurface) => {
      if (followed.has(surface)) return
      followed.add(surface)
      const keep = () => {
        const data = processor.getSurface(surface.id) === surface && filledIn(surface.id)
        if (data) void runtime.keepWidgetData(surface.id, data).catch(failed('data not kept'))
      }
      surface.dataModel.subscribe('/', () => {
        clearTimeout(pauses.get(surface.id))
        pauses.set(surface.id, setTimeout(keep, TYPING_PAUSE_MS))
      })
    }
    const draw = (batch: WidgetsBatch) => {
      origins = batch.origins
      const pinned = new Set(batch.pinned)
      processor.processMessagesWithErrors(batch.messages)
      for (const surface of processor.getSurfaces().values()) if (origins[surface.id]) followTyping(surface)
      setCards(
        [...processor.getSurfaces().values()].map((surface) => ({
          surface,
          leaving: batch.leaving[surface.id],
          origin: origins[surface.id],
          pinned: pinned.has(surface.id),
        })),
      )
    }

    // Listens first and asks after: what arrives in between waits, and the snapshot already has part of it.
    let last: number | null = null
    const early: WidgetsBatch[] = []
    const follow = (batch: WidgetsBatch) => {
      if (last === null) early.push(batch)
      else if (batch.seq > last) {
        last = batch.seq
        draw(batch)
      }
    }
    const stop = runtime.onWidgets(follow)
    let disposed = false
    runtime
      .getWidgets()
      .then((snapshot) => {
        if (disposed) return
        last = snapshot.seq
        draw(snapshot)
        early.splice(0).forEach(follow)
      })
      .catch(failed('no snapshot'))
    return () => {
      disposed = true
      for (const pause of pauses.values()) clearTimeout(pause)
      stop()
      processor.dispose()
    }
  }, [])

  return cards
}
