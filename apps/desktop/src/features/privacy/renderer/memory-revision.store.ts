import { create } from 'zustand'

interface MemoryRevisionState {
  revision: number
  bump: () => void
}

// Shared counter: clearing history bumps it so the memory list reloads without a remount.
export const useMemoryRevisionStore = create<MemoryRevisionState>((set) => ({
  revision: 0,
  bump: () => set((state) => ({ revision: state.revision + 1 })),
}))
