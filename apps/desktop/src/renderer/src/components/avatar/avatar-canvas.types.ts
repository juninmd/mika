import type { VTuberExpression } from '@mika/sdk/contracts'
import type { AvatarMood } from '../../lib/avatar-mood'
import type { ConversationPhase, SpeechTone } from '../../lib/conversation'
import type { VowelWeights } from '../../lib/lip-sync-vowels'

/** Pedido de ação do usuário (roda de animações). Cada pedido é um objeto novo: repetir o mesmo nome toca de novo. */
export interface AvatarActionRequest {
  name: string
  /** Seconds into the action to join it at (a countdown already running). */
  from?: number
  /** Her own idea, not the owner's: no sound effects, and anything that is asked for replaces it. */
  spontaneous?: boolean
}

/** Props do canvas de avatar, em UM lugar — `Live2DCanvas` e `VrmCanvas` são intercambiáveis por `App.tsx`. */
export interface AvatarCanvasProps {
  expression: VTuberExpression
  intensity?: number
  /** Counts the poses her own sentences asked for; a new number plays `expression` again even if it did not change. */
  cue?: number
  /** Who has the floor in the conversation. */
  phase?: ConversationPhase
  /** How the sentence being said ends. */
  tone?: SpeechTone
  /** The mood she is in, under whatever her sentences express. */
  mood?: AvatarMood
  modelPath: string
  /** Ação nomeada a tocar a cada pedido novo. `null` significa "nenhuma ação pendente". */
  action?: AvatarActionRequest | null
  volumeRef?: { current: number }
  vowelsRef?: { current: VowelWeights }
  mouseRef?: { current: { x: number; y: number } | undefined }
  isSpeaking?: boolean
  onAvatarInteract?: (x?: number, y?: number) => void
  /** Mini window: frame the head alone (VRM); Live2D keeps its whole-body fit, just smaller. */
  headOnly?: boolean
}
