import type {
  IntegrationsRequest,
  IntegrationsView,
  NormalizedRect,
  ScreenAskCapture,
  SkillSuggestion,
  UserThemesListResponse,
} from '@mika/sdk/contracts'

/** Integrações que vieram depois do núcleo: temas por arquivo, e as que se somarem aqui. */
export type IntegrationsRuntimeApi = {
  /** Temas de `<app_data>/themes/*.json`, inclusive os inválidos (com o motivo). */
  getUserThemes: () => Promise<UserThemesListResponse>
  openUserThemesDir: () => Promise<{ ok: true; path: string }>
  /** Um arquivo da pasta de temas mudou: releia a lista. */
  onUserThemesChanged: (callback: () => void) => () => void
  /** Próxima mensagem provável do usuário depois de um turno; `null` quando não há boa aposta. */
  onPromptSuggestion: (callback: (payload: { text: string | null }) => void) => () => void
  /** Skill proposta depois de uma correção, ainda não gravada. */
  getSkillSuggestion: () => Promise<SkillSuggestion | null>
  saveSkillSuggestion: () => Promise<void>
  dismissSkillSuggestion: () => Promise<void>
  onSkillSuggestion: (callback: (payload: { suggestion: SkillSuggestion }) => void) => () => void
  /** Captura a tela (a janela da Mika se esconde no instante da foto). */
  captureScreenForAsk: () => Promise<ScreenAskCapture>
  askAboutScreen: (request: {
    question: string
    crop: NormalizedRect | null
    redactions: NormalizedRect[]
  }) => Promise<string>
  cancelScreenAsk: () => Promise<void>
  /** Atalho global: a captura já veio feita (ou `error`). */
  onScreenAskOpen: (callback: (payload: ScreenAskCapture | { error: string }) => void) => () => void
  /** Aba Integrações: API local, webhooks, pontes e agentes de código. */
  integrations: (request: IntegrationsRequest) => Promise<IntegrationsView>
  revealApiToken: () => Promise<string>
  /** Fala do usuário que chegou pela API ou por uma ponte: aparece no chat. */
  onExternalUserMessage: (callback: (payload: { content: string; source: string }) => void) => () => void
}
