import type { CharacterCardPreview } from '../../../shared/electron-api-types'

export type CardFieldWrites = Array<[path: string, value: string]>

/**
 * `character.*` fields the card fills. What the card does not bring stays as it is, except the reminder: it is
 * read before every reply, and one left by the previous character would speak over the new one.
 */
export function cardFieldWrites(card: CharacterCardPreview, greeting: string): CardFieldWrites {
  const instructions = [
    card.systemPrompt,
    greeting && `Primeira fala: ${greeting}`,
    card.examples && `Exemplos de estilo:\n${card.examples}`,
  ].filter(Boolean)
  const writes: CardFieldWrites = [['character.name', card.name]]
  if (card.persona) writes.push(['character.personality', card.persona])
  if (instructions.length > 0) writes.push(['character.customInstructions', instructions.join('\n\n')])
  writes.push(['character.finalReminder', card.finalReminder])
  return writes
}
