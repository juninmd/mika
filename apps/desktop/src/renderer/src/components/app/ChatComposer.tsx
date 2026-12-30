import { CHAT_MAX_ATTACHMENTS, type ChatAttachment } from '@mika/sdk/contracts'
import { MOTION } from '@mika/sdk-ui/settings'
import { motion } from 'framer-motion'
import { useActionState, useCallback, useEffect, useRef, useState } from 'react'
import { useAutoResizeTextarea } from '../../hooks/useAutoResizeTextarea'
import { useChatComposerKeyboard } from '../../hooks/useChatComposerKeyboard'
import { useComposerAttachments } from '../../hooks/useComposerAttachments'
import { useComposerSpeech } from '../../hooks/useComposerSpeech'
import { useI18n } from '../../hooks/useI18n'
import { useSlashCommandSuggestions } from '../../hooks/useSlashCommandSuggestions'
import { chipShouldShow, usableSuggestion } from '../../lib/next-prompt-chip'
import { getElectronApi } from '../../lib/shell-api'
import { useChatStore } from '../../store/useChatStore'
import { usePromptSuggestionStore } from '../../store/usePromptSuggestionStore'
import type { AppAttachmentPreview } from './app-shell.types'
import { ComposerForm, MAX_MSG_LENGTH, PLACEHOLDERS, SlashCommandMenu } from './chat-composer-subcomponents'
import { NextPromptChip } from './NextPromptChip'

type ChatComposerProps = {
  value: string
  onChange: (next: string) => void
  onClose: () => void
  onSend: (attachments?: ChatAttachment[], previews?: AppAttachmentPreview[]) => void | Promise<void>
  onSendText?: (text: string) => void
  speechLang?: string
}

export function ChatComposer({ value, onChange, onClose, onSend, onSendText, speechLang }: ChatComposerProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const isComposingRef = useRef(false)
  const [isFocused, setIsFocused] = useState(false)
  const { files, filesRef, dragging, pick, paste, remove, take } = useComposerAttachments()
  const { t, locale } = useI18n()
  const [placeholderKey] = useState(
    () => PLACEHOLDERS[Math.floor(Math.random() * PLACEHOLDERS.length)] as (typeof PLACEHOLDERS)[number],
  )
  const suggestion = usableSuggestion(usePromptSuggestionStore((state) => state.suggestion))
  const placeholder = t(placeholderKey)
  const valueRef = useRef(value)
  valueRef.current = value
  const onSendRef = useRef(onSend)
  onSendRef.current = onSend
  const handleChange = useCallback(
    (next: string) => {
      if (next) usePromptSuggestionStore.getState().setSuggestion(null)
      onChange(next)
    },
    [onChange],
  )

  const {
    listening,
    processing: transcribing,
    stop: stopListening,
  } = useComposerSpeech({
    speechLang: speechLang || locale,
    onChange: handleChange,
    textareaRef,
  })

  useAutoResizeTextarea(textareaRef, 240, value)

  const [, submitAction, isSending] = useActionState<null, FormData>(async (prev) => {
    if (!valueRef.current.trim() && filesRef.current.length === 0) return prev
    usePromptSuggestionStore.getState().setSuggestion(null)
    const { attachments, previews } = take()
    await onSendRef.current(attachments, previews)
    return prev
  }, null)

  const canSend = (Boolean(value.trim()) || files.length > 0) && !isSending

  const handleCancel = useCallback(() => {
    const { runtime } = getElectronApi()
    void runtime.stopSpeaking()
    void runtime.cancelChatMessage()
  }, [])
  const nearLimit = value.length >= MAX_MSG_LENGTH * 0.9
  const atLimit = value.length >= MAX_MSG_LENGTH

  const onRecallLastMessage = useCallback(() => {
    const messages = useChatStore.getState().messages
    const lastUser = [...messages].reverse().find((m) => m.role === 'user')
    if (lastUser?.content) {
      onChange(lastUser.content)
      requestAnimationFrame(() => {
        if (textareaRef.current) {
          textareaRef.current.selectionStart = textareaRef.current.value.length
          textareaRef.current.selectionEnd = textareaRef.current.value.length
        }
      })
    }
  }, [onChange])

  const onAcceptSuggestion = useCallback(() => {
    const next = usableSuggestion(usePromptSuggestionStore.getState().suggestion)
    if (!next) return false
    onChange(next)
    usePromptSuggestionStore.getState().setSuggestion(null)
    return true
  }, [onChange])

  const slashCommands = useSlashCommandSuggestions(value, onChange)

  const { handleKeyDown } = useChatComposerKeyboard({
    isComposingRef,
    canSend,
    listening,
    stopListening,
    onClose,
    onRecallLastMessage,
    onAcceptSuggestion,
    slashMenu: {
      isOpen: slashCommands.isOpen,
      onNavigate: slashCommands.navigate,
      onSelect: slashCommands.select,
      onClose: slashCommands.close,
    },
  })

  useEffect(() => {
    textareaRef.current?.focus()
  }, [])

  return (
    <div
      className="absolute inset-x-0 bottom-20 flex justify-center px-4"
      style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
    >
      <motion.div {...MOTION.sheet} className="relative mx-auto w-full max-w-2xl">
        {slashCommands.isOpen && (
          <SlashCommandMenu
            matches={slashCommands.matches}
            selectedIndex={slashCommands.selectedIndex}
            onPick={slashCommands.select}
            onHover={slashCommands.setSelectedIndex}
          />
        )}

        {chipShouldShow(suggestion, value, isSending) && (
          <NextPromptChip
            suggestion={suggestion}
            onSend={() => {
              usePromptSuggestionStore.getState().setSuggestion(null)
              onSendText?.(suggestion)
            }}
            onDismiss={() => {
              usePromptSuggestionStore.getState().setSuggestion(null)
              textareaRef.current?.focus()
            }}
          />
        )}

        <ComposerForm
          submitAction={submitAction}
          listening={listening}
          transcribing={transcribing}
          isFocused={isFocused}
          value={value}
          placeholder={placeholder}
          textareaRef={textareaRef}
          isComposingRef={isComposingRef}
          handleKeyDown={handleKeyDown}
          setIsFocused={setIsFocused}
          nearLimit={nearLimit}
          atLimit={atLimit}
          canSend={canSend}
          isSending={isSending}
          onClose={onClose}
          onChange={handleChange}
          onCancel={handleCancel}
          files={files.map((file) => file.preview)}
          dragging={dragging}
          canAttach={files.length < CHAT_MAX_ATTACHMENTS}
          onAttach={() => void pick()}
          onPaste={paste}
          onRemoveFile={remove}
          slashMatches={slashCommands.isOpen ? slashCommands.matches : undefined}
          slashSelectedIndex={slashCommands.selectedIndex}
        />
      </motion.div>
    </div>
  )
}
