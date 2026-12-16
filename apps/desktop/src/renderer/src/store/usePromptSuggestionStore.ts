import { create } from 'zustand'

type PromptSuggestionState = {
  /** O que o usuário provavelmente digita em seguida; some ao digitar, aceitar ou enviar. */
  suggestion: string | null
  setSuggestion: (text: string | null) => void
}

export const usePromptSuggestionStore = create<PromptSuggestionState>((set) => ({
  suggestion: null,
  setSuggestion: (text) => set({ suggestion: text }),
}))
