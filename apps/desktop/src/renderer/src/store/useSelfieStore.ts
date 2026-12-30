import { create } from 'zustand'

interface SelfieState {
  /** Address of the photo opened over everything (`SelfieViewer`); null = none. */
  open: string | null
  show: (address: string) => void
  close: () => void
}

export const useSelfieStore = create<SelfieState>((set) => ({
  open: null,
  show: (address) => set({ open: address }),
  close: () => set({ open: null }),
}))
