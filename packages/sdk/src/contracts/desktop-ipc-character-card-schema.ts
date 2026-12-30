import { z } from 'zod'

/** An entry of the card's `character_book`, in the shape `topic_notes_import` takes back. */
const cardNoteSchema = z.object({
  title: z.string(),
  keys: z.array(z.string()),
  alsoKeys: z.array(z.string()),
  content: z.string(),
  always: z.boolean(),
  enabled: z.boolean().nullable(),
})

/** What `card_import.rs` reads from the file: nothing is saved until the user accepts the preview. */
export const characterCardPreviewSchema = z.object({
  name: z.string(),
  persona: z.string(),
  greetings: z.array(z.string()),
  examples: z.string(),
  systemPrompt: z.string(),
  finalReminder: z.string(),
  creatorNotes: z.string(),
  tags: z.array(z.string()),
  notes: z.array(cardNoteSchema),
  skippedNotes: z.number(),
  cut: z.array(z.string()),
  needsUserName: z.boolean(),
})
