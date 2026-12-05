import { describe, expect, it } from 'vitest'
import { isWatchCaptureOk } from '../neural-wheel-actions'

/** Contrato do "Olhar a tela": só uma captura com análise conta como sucesso; qualquer outra resposta precisa avisar a falha. */
describe('isWatchCaptureOk', () => {
  it('aceita captura com análise', () => {
    expect(isWatchCaptureOk({ success: true, data: { analysis: 'tela com um editor aberto' } })).toBe(true)
  })

  it('rejeita success:false sem lançar, para o usuário ver o desfecho', () => {
    expect(isWatchCaptureOk({ success: false, error: 'blocked' })).toBe(false)
  })

  it('rejeita sucesso sem análise', () => {
    expect(isWatchCaptureOk({ success: true, data: {} })).toBe(false)
    expect(isWatchCaptureOk({ success: true, data: { analysis: '' } })).toBe(false)
  })

  it('rejeita resposta ausente ou malformada', () => {
    expect(isWatchCaptureOk(undefined)).toBe(false)
    expect(isWatchCaptureOk(null)).toBe(false)
    expect(isWatchCaptureOk('ok')).toBe(false)
  })
})
