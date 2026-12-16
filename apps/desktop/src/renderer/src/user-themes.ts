import type { UserTheme } from '@mika/sdk/contracts'
import { create } from 'zustand'
import { defineTheme, type Theme, type ThemePalette } from './theme-palette'

/** Prefixo do id salvo em `character.theme`: um arquivo nunca colide com um tema embutido. */
export const USER_THEME_PREFIX = 'user:'

export function toUserTheme(entry: UserTheme): Theme | null {
  if (entry.error) return null
  return defineTheme(`${USER_THEME_PREFIX}${entry.id}`, entry.name, entry.scheme, entry.colors as ThemePalette)
}

type UserThemeState = {
  dir: string | null
  entries: UserTheme[]
  themes: Theme[]
  setList: (dir: string, entries: UserTheme[]) => void
}

/** Temas de `<app_data>/themes`, relidos quando um arquivo muda (`onUserThemesChanged`). */
export const useUserThemeStore = create<UserThemeState>((set) => ({
  dir: null,
  entries: [],
  themes: [],
  setList: (dir, entries) =>
    set({ dir, entries, themes: entries.map(toUserTheme).filter((theme): theme is Theme => theme !== null) }),
}))

export function userThemes(): Theme[] {
  return useUserThemeStore.getState().themes
}
