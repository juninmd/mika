import { describe, expect, it } from 'vitest'
import { DESKTOP_WIDGETS_ROUTES, widgetsBatchSchema, widgetsRequestSchema } from '../desktop-ipc-widgets-schemas'

describe('widgets contract for pinned cards', () => {
  it('the batch carries the pinned surface ids', () => {
    const parsed = widgetsBatchSchema.parse({ seq: 1, messages: [], leaving: {}, origins: {}, pinned: ['quote'] })
    expect(parsed.pinned).toEqual(['quote'])
  })

  it('a pin request needs the surface id and a boolean', () => {
    expect(widgetsRequestSchema.parse({ op: 'pin', surfaceId: 'quote', pinned: true })).toEqual({
      op: 'pin',
      surfaceId: 'quote',
      pinned: true,
    })
    expect(widgetsRequestSchema.safeParse({ op: 'pin', surfaceId: 'quote' }).success).toBe(false)
    expect(widgetsRequestSchema.safeParse({ op: 'pin', surfaceId: 'quote', pinned: 'yes' }).success).toBe(false)
    expect(
      DESKTOP_WIDGETS_ROUTES.widgets.requestSchema.safeParse({ op: 'pin', surfaceId: 'quote', pinned: false }).success,
    ).toBe(true)
  })
})
