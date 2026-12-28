import type { SurfaceModel } from '@a2ui/web_core'
import { MessageProcessor } from '@a2ui/web_core/processing'
import type { WidgetLeaving, WidgetsBatch } from '@mika/sdk/contracts'
import { getLocale } from '@mika/sdk/i18n'
import { useEffect, useState } from 'react'
import { rendererLog } from '../../lib/renderer-logger'
import { getElectronApi } from '../../lib/shell-api'
import { createWidgetCatalog } from './widget-catalog'
import type { WidgetComponent } from './widget-component'

export type WidgetSurface = SurfaceModel<WidgetComponent>

export type WidgetCard = { surface: WidgetSurface; leaving?: WidgetLeaving }

/** The cards on the desktop, oldest first, kept in step with the backend's board. */
export function useWidgetSurfaces(): WidgetCard[] {
  const [cards, setCards] = useState<WidgetCard[]>([])

  useEffect(() => {
    const { runtime } = getElectronApi()
    const failed = (what: string) => (error: unknown) => rendererLog.warn(`[widgets] ${what}`, error)
    const processor = new MessageProcessor<WidgetComponent>(
      [createWidgetCatalog(getLocale(), (url) => void runtime.openWidgetUrl(url).catch(failed('link refused')))],
      undefined,
      {
        version: '1.0',
        // Actions and drawing errors leave by the same door.
        unifiedOutbound: true,
        outboundListener: (message) => runtime.sendWidgetMessage({ ...message }).catch(failed('message refused')),
      },
    )
    const draw = ({ messages, leaving }: WidgetsBatch) => {
      processor.processMessagesWithErrors(messages)
      setCards([...processor.getSurfaces().values()].map((surface) => ({ surface, leaving: leaving[surface.id] })))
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
      stop()
      processor.dispose()
    }
  }, [])

  return cards
}
