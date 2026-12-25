// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AUDIO_INPUT_DEVICE_KEY } from '../../lib/audio-storage-keys'
import { useAudioDevices } from '../useAudioDevices'

/** Like a real webview: device names stay hidden until the microphone has been opened once. */
function stubWebviewAudio() {
  let opened = false
  const mediaDevices = {
    enumerateDevices: async () => [
      { kind: 'audioinput', deviceId: opened ? 'usb' : '', label: opened ? 'USB microphone' : '' },
    ],
    getUserMedia: async () => {
      opened = true
      return { getTracks: () => [{ stop: vi.fn() }] }
    },
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }
  vi.stubGlobal('navigator', { ...navigator, mediaDevices })
  vi.stubGlobal(
    'AudioContext',
    class {
      createAnalyser = () => ({ frequencyBinCount: 1, getByteFrequencyData: vi.fn() })
      createMediaStreamSource = () => ({ connect: vi.fn() })
      close = async () => undefined
    },
  )
}

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

describe('audio devices panel state', () => {
  it('shows the system default when the config never chose a microphone', () => {
    stubWebviewAudio()
    // What `useShellVoiceConfig` mirrors from a fresh config (`audio.inputDeviceId: ""`).
    localStorage.setItem(AUDIO_INPUT_DEVICE_KEY, '')
    const { result } = renderHook(() => useAudioDevices())
    expect(result.current.selectedInputId).toBe('default')
  })

  it('a microphone test that works grants access and brings the real device names', async () => {
    stubWebviewAudio()
    const { result } = renderHook(() => useAudioDevices())
    await act(() => result.current.startMonitoring())
    expect(result.current.isMonitoring).toBe(true)
    expect(result.current.permissionState).toBe('granted')
    await waitFor(() => expect(result.current.inputs.map((d) => d.label)).toEqual(['USB microphone']))
  })
})
