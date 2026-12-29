import { describe, expect, it } from 'vitest'
import { formatToolDetail } from '../chat-history-tool-detail'

const raw = '{"data":{"arch":"x64","machine":{"cpuUsagePercent":42.0,"memoryTotalMB":16087}}}'

describe('formatToolDetail', () => {
  it('pretty-prints valid JSON with two-space indentation', () => {
    const detail = formatToolDetail(raw)
    expect(detail).toEqual({
      kind: 'json',
      text: JSON.stringify(JSON.parse(raw), null, 2),
      truncated: false,
    })
    expect(detail.text).toContain('\n  "data": {')
  })

  it('repairs a truncated legacy JSON summary and pretty-prints the parseable prefix', () => {
    const truncated =
      '{"data":{"arch":"x64","machine":{"memoryTotalMB":16087},"mikaProcess":{"memoryMB":875,"uptimeSec…'
    const detail = formatToolDetail(truncated)
    expect(detail.kind).toBe('json')
    expect(detail.truncated).toBe(true)
    expect(detail.text).toBe(
      `${JSON.stringify({ data: { arch: 'x64', machine: { memoryTotalMB: 16087 }, mikaProcess: { memoryMB: 875 } } }, null, 2)}\n…`,
    )
  })

  it('treats invalid braced text as wrapping text instead of JSON', () => {
    const broken = '{"data": not-json}'
    expect(formatToolDetail(broken)).toEqual({ kind: 'text', text: broken, truncated: false })
  })

  it('keeps non-JSON summaries as wrapping text', () => {
    expect(formatToolDetail('  Capturou a tela principal (1920x1080)  ')).toEqual({
      kind: 'text',
      text: 'Capturou a tela principal (1920x1080)',
      truncated: false,
    })
  })

  it('returns an empty text detail for an empty summary', () => {
    expect(formatToolDetail('   ')).toEqual({ kind: 'text', text: '', truncated: false })
  })
})
