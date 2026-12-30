import { expect, it } from 'vitest'
import { type ChatHistoryMessage, mergeHistoryMessages } from '../chat-history-utils'

const said = (id: string, content: string, timestamp: number): ChatHistoryMessage => ({
  id,
  role: 'user',
  content,
  timestamp,
})
const ids = (messages: ChatHistoryMessage[]) => messages.map((message) => message.id)
const YESTERDAY = 1_000_000
const NOW = 90_000_000

it('shows a message whose text was already said before', () => {
  const stored = [said('db-1', 'ok', YESTERDAY)]
  expect(ids(mergeHistoryMessages(stored, [said('live-1', 'ok', NOW)]))).toEqual(['db-1', 'live-1'])
})

it('shows both when the same thing is said twice in this session', () => {
  const live = [said('live-1', 'oi', NOW), said('live-2', 'oi', NOW + 1000)]
  const once = mergeHistoryMessages([], live)
  expect(ids(once)).toEqual(['live-1', 'live-2'])
  expect(mergeHistoryMessages(once, live)).toBe(once)
})

it('still shows once a live message that the backend stored at the end of a long turn', () => {
  const stored = [said('db-1', 'oi', YESTERDAY), said('db-2', 'oi', NOW + 40_000)]
  expect(mergeHistoryMessages(stored, [said('live-1', 'oi', NOW)])).toBe(stored)
})

it('keeps the live image previews on the stored row it pairs with', () => {
  const preview = { mimeType: 'image/png' as const, preview: 'data:image/jpeg;base64,UHJldmlldw==' }
  const stored = [said('db-1', 'que cor?', NOW + 500)]
  const live = [{ ...said('live-1', 'que cor?', NOW), attachmentPreviews: [preview] }]
  const merged = mergeHistoryMessages(stored, live)
  expect(merged).toHaveLength(1)
  expect(merged[0]?.id).toBe('db-1')
  expect(merged[0]?.attachmentPreviews).toEqual([preview])
})

it('keeps the previews stored on the row instead of overwriting them with the live bubble', () => {
  const storedPreview = { mimeType: 'image/png' as const, preview: 'data:image/jpeg;base64,U3RvcmVk' }
  const livePreview = { mimeType: 'image/png' as const, preview: 'data:image/jpeg;base64,TGl2ZQ==' }
  const stored = [{ ...said('db-1', 'que cor?', NOW + 500), attachmentPreviews: [storedPreview] }]
  const live = [{ ...said('live-1', 'que cor?', NOW), attachmentPreviews: [livePreview] }]
  const merged = mergeHistoryMessages(stored, live)
  expect(merged).toHaveLength(1)
  expect(merged[0]?.attachmentPreviews).toEqual([storedPreview])
})
