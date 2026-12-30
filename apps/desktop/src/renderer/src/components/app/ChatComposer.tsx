import type {
  AcpFilesDragged,
  AcpPickedFile,
  AcpPromptImage,
  ChatAttachment,
  ChatAttachmentMimeType,
} from '@mika/sdk/contracts'
import { ACP_IMAGE_TYPES, CHAT_MAX_ATTACHMENTS } from '@mika/sdk/contracts'
import { MOTION } from '@mika/sdk-ui/settings'
import { motion } from 'framer-motion'
import { type ClipboardEvent, useActionState, useCallback, useEffect, useEffectEvent, useRef, useState } from 'react'
import { imageFromPicked, readPromptImage } from '../../../settings/acp/prompt-attachments'
import { useAutoResizeTextarea } from '../../hooks/useAutoResizeTextarea'
import { useChatComposerKeyboard } from '../../hooks/useChatComposerKeyboard'
import { useComposerSpeech } from '../../hooks/useComposerSpeech'
import { useI18n } from '../../hooks/useI18n'
import { useSlashCommandSuggestions } from '../../hooks/useSlashCommandSuggestions'
import { chipShouldShow, usableSuggestion } from '../../lib/next-prompt-chip'
import { getElectronApi } from '../../lib/shell-api'
import { useChatStore } from '../../store/useChatStore'
import { usePromptSuggestionStore } from '../../store/usePromptSuggestionStore'
import { useUIStore } from '../../store/useUIStore'
import type { AppAttachmentPreview } from './app-shell.types'
import { ComposerForm, MAX_MSG_LENGTH, PLACEHOLDERS, SlashCommandMenu } from './chat-composer-subcomponents'
import { NextPromptChip } from './NextPromptChip'

type ComposerImage = AcpPromptImage & { path?: string }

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
  const [images, setImages] = useState<ComposerImage[]>([])
  const imagesRef = useRef<ComposerImage[]>([])
  imagesRef.current = images
  const [dragging, setDragging] = useState(false)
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

  const notifyRefused = useCallback(
    (count: number) => {
      if (count <= 0) return
      useUIStore.getState().addNotification('warning', t('shell.composer.imagesRefused', { count }))
    },
    [t],
  )

  const addImages = useCallback(
    (added: ComposerImage[], refused = 0) => {
      const current = imagesRef.current
      const room = Math.max(0, CHAT_MAX_ATTACHMENTS - current.length)
      const fresh = added.slice(0, room)
      const next = [...current, ...fresh]
      imagesRef.current = next
      setImages(next)
      notifyRefused(refused + (added.length - fresh.length))
    },
    [notifyRefused],
  )

  const attachPicked = useCallback(
    async (picked: AcpPickedFile[]) => {
      const read = await Promise.all(
        picked.map(async (file) => ({ path: file.path, image: await imageFromPicked(file) })),
      )
      const imagesRead = read.flatMap(({ path, image }) => (image ? [{ ...image, path }] : []))
      const fresh = imagesRead.filter(
        ({ path }) => !path || !imagesRef.current.some((existing) => existing.path === path),
      )
      addImages(fresh, picked.length - imagesRead.length)
    },
    [addImages],
  )

  const pickImages = useCallback(async () => {
    try {
      await attachPicked(await getElectronApi().runtime.pickAcpFiles({}))
    } catch {
      useUIStore.getState().addNotification('error', t('shell.composer.attachFailed'))
    }
  }, [attachPicked, t])

  const handlePaste = useCallback(
    (event: ClipboardEvent<HTMLFormElement>) => {
      const files = [...event.clipboardData.files]
      if (files.length === 0) return
      const imageFiles = files.filter((file) => ACP_IMAGE_TYPES.includes(file.type as ChatAttachmentMimeType))
      if (imageFiles.length === 0) return
      event.preventDefault()
      void Promise.all(imageFiles.map(readPromptImage)).then((read) => {
        const imagesRead = read.filter((image): image is AcpPromptImage => image !== null)
        addImages(imagesRead, files.length - imagesRead.length)
      })
    },
    [addImages],
  )

  const followDrop = useEffectEvent(({ phase, files }: AcpFilesDragged) => {
    setDragging(phase === 'over')
    if (phase === 'drop' && files.length > 0) void attachPicked(files)
  })
  useEffect(() => getElectronApi().runtime.onAcpFilesDragged((event) => followDrop(event)), [])

  const removeImage = useCallback((index: number) => {
    setImages((current) => {
      const next = current.filter((_, position) => position !== index)
      imagesRef.current = next
      return next
    })
  }, [])

  const [, submitAction, isSending] = useActionState<null, FormData>(async (prev) => {
    const attached = imagesRef.current
    if (!valueRef.current.trim() && attached.length === 0) return prev
    usePromptSuggestionStore.getState().setSuggestion(null)
    const attachments: ChatAttachment[] = attached.map(({ mimeType, data }) => ({ type: 'image', mimeType, data }))
    const previews: AppAttachmentPreview[] = attached.map(({ mimeType, preview }) => ({ mimeType, preview }))
    imagesRef.current = []
    setImages([])
    await onSendRef.current(attachments, previews)
    return prev
  }, null)

  const canSend = (Boolean(value.trim()) || images.length > 0) && !isSending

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
          images={images}
          dragging={dragging}
          canAttach={images.length < CHAT_MAX_ATTACHMENTS}
          onAttach={() => void pickImages()}
          onPaste={handlePaste}
          onRemoveImage={removeImage}
          slashMatches={slashCommands.isOpen ? slashCommands.matches : undefined}
          slashSelectedIndex={slashCommands.selectedIndex}
        />
      </motion.div>
    </div>
  )
}
