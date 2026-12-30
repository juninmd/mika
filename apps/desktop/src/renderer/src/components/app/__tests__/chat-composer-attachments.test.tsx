// @vitest-environment jsdom
import { setLocale, whenLocaleReady } from '@mika/sdk/i18n'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { useUIStore } from '../../../store/useUIStore'
import { ChatComposer } from '../ChatComposer'

const runtime = vi.hoisted(() => ({
  pickAcpFiles: vi.fn(),
  onAcpFilesDragged: vi.fn<(callback: (payload: unknown) => void) => () => void>(),
  getSettingsConfig: vi.fn(async () => ({ config: {} })),
  getUiPrefs: vi.fn(async () => null),
  onConfigChanged: vi.fn(() => () => {}),
}))

const attachmentsApi = vi.hoisted(() => ({
  imageFromPicked: vi.fn(),
  readPromptImage: vi.fn(),
}))

vi.mock('../../../lib/shell-api', () => ({
  getElectronApi: () => ({ runtime }),
}))

vi.mock('../../../../settings/acp/prompt-attachments', () => attachmentsApi)

const IMAGE = {
  mimeType: 'image/png',
  data: 'QUJD',
  preview: 'data:image/jpeg;base64,UHJldmlldw==',
}

const PICKED = {
  path: '/tmp/quadrado.png',
  name: 'quadrado.png',
  image: { mimeType: 'image/png', data: 'QUJD' },
}

function mount(onSend = vi.fn(async () => {})) {
  const utils = render(<ChatComposer value="" onChange={vi.fn()} onClose={vi.fn()} onSend={onSend} />)
  return { ...utils, onSend }
}

beforeAll(async () => {
  setLocale('pt-BR')
  await whenLocaleReady()
})
afterAll(async () => {
  setLocale('pt-BR')
  await whenLocaleReady()
})
beforeEach(() => {
  vi.clearAllMocks()
  useUIStore.setState({ notifications: [] })
  runtime.onAcpFilesDragged.mockReturnValue(vi.fn())
  runtime.pickAcpFiles.mockResolvedValue([PICKED])
  attachmentsApi.imageFromPicked.mockResolvedValue(IMAGE)
})
afterEach(cleanup)

describe('ChatComposer image attachments', () => {
  it('attaches images picked from the native file dialog and removes them with the chip button', async () => {
    mount()
    fireEvent.click(screen.getByTestId('composer-attach'))
    await waitFor(() => expect(screen.getAllByTestId('composer-attachment')).toHaveLength(1))
    expect(runtime.pickAcpFiles).toHaveBeenCalledWith({})
    expect(screen.getByRole('img', { name: 'Imagem anexada 1' }).getAttribute('src')).toBe(IMAGE.preview)

    fireEvent.click(screen.getByTestId('composer-remove-attachment'))
    await waitFor(() => expect(screen.queryAllByTestId('composer-attachment')).toHaveLength(0))
  })

  it('allows sending an image-only message and forwards the base64 payload with its preview', async () => {
    const { onSend } = mount()
    expect((screen.getByRole('button', { name: 'Enviar mensagem' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByTestId('composer-attach'))
    await waitFor(() => expect(screen.getAllByTestId('composer-attachment')).toHaveLength(1))
    const send = screen.getByRole('button', { name: 'Enviar mensagem' })
    await waitFor(() => expect((send as HTMLButtonElement).disabled).toBe(false))
    fireEvent.click(send)
    await waitFor(() =>
      expect(onSend).toHaveBeenCalledWith(
        [{ type: 'image', mimeType: 'image/png', data: 'QUJD' }],
        [{ mimeType: 'image/png', preview: IMAGE.preview }],
      ),
    )
  })

  it('caps the composer at four images and warns about the refused ones', async () => {
    const picked = Array.from({ length: 5 }, (_, index) => ({
      ...PICKED,
      path: `/tmp/img-${index}.png`,
    }))
    attachmentsApi.imageFromPicked.mockImplementation(async (file: { path: string; name: string; image: unknown }) => ({
      ...IMAGE,
      path: file.path,
    }))
    runtime.pickAcpFiles.mockResolvedValue(picked)
    mount()
    fireEvent.click(screen.getByTestId('composer-attach'))
    await waitFor(() => expect(screen.getAllByTestId('composer-attachment')).toHaveLength(4))
    expect((screen.getByTestId('composer-attach') as HTMLButtonElement).disabled).toBe(true)
    expect(useUIStore.getState().notifications.at(-1)?.message).toContain('Imagens não anexadas: 1')
  })

  it('attaches images from a drop event on the main window and shows the drag overlay', async () => {
    let listener: ((payload: unknown) => void) | undefined
    runtime.onAcpFilesDragged.mockImplementation((callback) => {
      listener = callback
      return vi.fn()
    })
    mount()
    await waitFor(() => expect(listener).toBeDefined())
    act(() => listener?.({ phase: 'over', files: [] }))
    expect(screen.getByText('Solte para anexar imagens à conversa')).toBeTruthy()
    await act(async () => listener?.({ phase: 'drop', files: [PICKED] }))
    await waitFor(() => expect(screen.getAllByTestId('composer-attachment')).toHaveLength(1))
    expect(screen.queryByText('Solte para anexar imagens à conversa')).toBeNull()
  })
})
