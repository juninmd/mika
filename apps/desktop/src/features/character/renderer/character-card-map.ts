import type { CharacterCardPreview } from '../../../shared/electron-api-types'

export type CardFieldWrites = Array<[path: string, value: string]>

/** Campos de `character.*` que o card preenche; só o que o card traz é gravado, o resto fica como está. */
export function cardFieldWrites(card: CharacterCardPreview): CardFieldWrites {
  const instructions = [
    card.systemPrompt,
    card.greeting && `Primeira fala: ${card.greeting}`,
    card.examples && `Exemplos de estilo:\n${card.examples}`,
  ].filter(Boolean)
  const writes: CardFieldWrites = [['character.name', card.name]]
  if (card.persona) writes.push(['character.personality', card.persona])
  if (instructions.length > 0) writes.push(['character.customInstructions', instructions.join('\n\n')])
  return writes
}
