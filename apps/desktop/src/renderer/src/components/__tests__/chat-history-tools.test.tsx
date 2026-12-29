// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { ChatHistoryTools } from '../chat-history-tools'
import type { ChatToolTrace } from '../chat-history-utils'

afterEach(cleanup)

const raw = '{"data":{"arch":"x64","machine":{"cpuUsagePercent":42.0,"memoryTotalMB":16087}}}'

const systemTool: ChatToolTrace = {
  id: 't1',
  name: 'get_system_info',
  ok: true,
  summary: raw,
}

it('keeps the tool detail collapsed by default and pretty-prints JSON when expanded', () => {
  render(<ChatHistoryTools tools={[systemTool]} />)

  const trigger = screen.getByRole('button', { name: /Olhando o sistema/i })
  const detail = screen.getByTestId('history-tool-detail')
  expect(trigger.getAttribute('aria-expanded')).toBe('false')
  expect(detail.hasAttribute('hidden')).toBe(true)

  fireEvent.click(trigger)
  expect(trigger.getAttribute('aria-expanded')).toBe('true')
  expect(detail.hasAttribute('hidden')).toBe(false)
  const pre = detail.querySelector('pre')
  expect(pre?.textContent).toBe(JSON.stringify(JSON.parse(raw), null, 2))
  expect(pre?.className).toContain('whitespace-pre')
  expect(pre?.className).toContain('overflow-x-auto')
  expect(pre?.className).toContain('max-h-56')

  fireEvent.click(trigger)
  expect(trigger.getAttribute('aria-expanded')).toBe('false')
  expect(detail.hasAttribute('hidden')).toBe(true)
})

it('shows a human preview for text summaries and marks failures', () => {
  render(
    <ChatHistoryTools
      tools={[
        {
          id: 't2',
          name: 'vision_capture',
          ok: false,
          stillRunning: true,
          summary: 'Capturou a tela principal (1920x1080)',
        },
      ]}
    />,
  )

  const trigger = screen.getByRole('button', { name: /Capturou a tela principal.*desfecho não acompanhado/i })
  expect(trigger.getAttribute('aria-expanded')).toBe('false')
  const pre = screen.getByTestId('history-tool-detail').querySelector('pre')
  expect(pre?.textContent).toBe('Capturou a tela principal (1920x1080)')
  expect(pre?.className).toContain('whitespace-pre-wrap')
})
