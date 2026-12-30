import { describe, expect, it } from 'vitest'
import { parseResumeRecap } from '../game-recap'

describe('parseResumeRecap', () => {
  it('strips the prompt labels so the localized HUD never shows raw English prompt text', () => {
    const recap = parseResumeRecap('- Last session: Venceu o Margit.\n- Latest places: Stormveil, Liurnia')
    expect(recap).toEqual({ summary: 'Venceu o Margit.', places: ['Stormveil', 'Liurnia'] })
  })

  it('accepts a session summary without recorded places', () => {
    expect(parseResumeRecap('- Last session: Chegou à Cidade das Lágrimas.')).toEqual({
      summary: 'Chegou à Cidade das Lágrimas.',
      places: [],
    })
  })

  it('keeps commas inside the summary and ignores blank or empty input', () => {
    expect(parseResumeRecap('- Last session: Morreu, voltou, venceu.')?.summary).toBe('Morreu, voltou, venceu.')
    expect(parseResumeRecap('')).toBeNull()
    expect(parseResumeRecap('   \n ')).toBeNull()
    expect(parseResumeRecap('- Last session:   ')).toBeNull()
    expect(parseResumeRecap(null)).toBeNull()
  })
})
