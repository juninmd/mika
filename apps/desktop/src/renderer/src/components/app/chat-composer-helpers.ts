import type { TranslationDict } from '@mika/sdk/i18n'
import { Dices, Gamepad2, type LucideIcon, MessageCircleHeart, Monitor, UserSearch } from 'lucide-react'
import type { SlashCommandDef } from '../../hooks/shell-commands'
import { slashCommandOptionId } from '../../hooks/useSlashCommandSuggestions'

export const MAX_MSG_LENGTH = 2000

export const QUICK_ACTIONS: ReadonlyArray<{
  label: keyof TranslationDict
  msg: keyof TranslationDict
  icon: LucideIcon
}> = [
  { label: 'shell.composer.quick.screen', msg: 'shell.composer.quick.screenMsg', icon: Monitor },
  { label: 'shell.composer.quick.game', msg: 'shell.composer.quick.gameMsg', icon: Gamepad2 },
  { label: 'shell.composer.quick.who', msg: 'shell.composer.quick.whoMsg', icon: UserSearch },
  { label: 'shell.composer.quick.react', msg: 'shell.composer.quick.reactMsg', icon: MessageCircleHeart },
  { label: 'shell.composer.quick.surprise', msg: 'shell.composer.quick.surpriseMsg', icon: Dices },
]

export const PLACEHOLDERS: ReadonlyArray<keyof TranslationDict> = [
  'shell.composer.ph1',
  'shell.composer.ph2',
  'shell.composer.ph3',
  'shell.composer.ph4',
  'shell.composer.ph5',
  'shell.composer.ph6',
]

export function getComposerFormVisuals(listening: boolean, isFocused: boolean) {
  const borderClass = listening ? 'border-danger-rim' : isFocused ? 'border-accent-rim' : 'border-border-subtle'
  const gradient = listening
    ? 'linear-gradient(90deg, transparent 0%, color-mix(in srgb, var(--danger) 80%, transparent) 50%, transparent 100%)'
    : 'transparent'
  return { borderClass, gradientTop: gradient, gradientBottom: gradient }
}

export function resolveActiveSlashOptionId(matches: SlashCommandDef[], selectedIndex: number): string | undefined {
  const active = matches[selectedIndex]
  return active ? slashCommandOptionId(active.command) : undefined
}
