import type {
  AcpCreateSessionRequest,
  AcpFilesDragged,
  AcpPermissionRequestPayload,
  AcpPermissionResponseRequest,
  AcpPickedFile,
  AcpProbeAgentRequest,
  AcpProbeResult,
  AcpResumeSessionRequest,
  AcpSessionHistory,
  AcpSessionMetadata,
  AcpSessionPromptRequest,
  AcpSessionPromptResponse,
  AcpSessionUpdatePayload,
  AcpSetSessionConfigRequest,
  GlobalShortcutsReply,
  GlobalShortcutsRequest,
  IntegrationsRequest,
  IntegrationsView,
  NormalizedRect,
  ScreenAskCapture,
  SkillSuggestion,
  UserThemesListResponse,
  VisionReading,
  VisionWatchStatus,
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
  /** Leituras de tela desta sessão, da mais antiga para a mais nova; só em memória. */
  getVisionHistory: () => Promise<VisionReading[]>
  /** `null` antes da primeira olhada periódica. */
  getVisionWatchStatus: () => Promise<VisionWatchStatus | null>
  clearVisionHistory: () => Promise<void>
  cancelScreenAsk: () => Promise<void>
  /** Aba Atalhos: lista, grava, liga e desliga as teclas globais. A resposta traz sempre a lista inteira. */
  globalShortcuts: (request: GlobalShortcutsRequest) => Promise<GlobalShortcutsReply>
  /** Atalho global: a captura já veio feita (ou `error`). */
  onScreenAskOpen: (callback: (payload: ScreenAskCapture | { error: string }) => void) => () => void
  /** Aba Integrações: API local, webhooks, pontes e agentes de código. */
  integrations: (request: IntegrationsRequest) => Promise<IntegrationsView>
  revealApiToken: () => Promise<string>
  /** Fala do usuário que chegou pela API ou por uma ponte: aparece no chat. */
  onExternalUserMessage: (callback: (payload: { content: string; source: string }) => void) => () => void
}

/** ACP: probe, sessões persistentes, permissões e streaming isolado do harness. */
export type AcpRuntimeApi = {
  /** Probe/"Testar" de um agente configurado (initialize + session/new, depois encerra). */
  probeAcpAgent: (request: AcpProbeAgentRequest) => Promise<AcpProbeResult>
  /** Seletor de pastas do sistema; `null` quando o usuário cancela. */
  pickAcpFolder: (request: { startIn?: string }) => Promise<string | null>
  /** Seletor de arquivos do sistema; vazio quando o usuário cancela. */
  pickAcpFiles: (request: { startIn?: string }) => Promise<AcpPickedFile[]>
  /** Sessões persistentes (vivas + salvas em disco). */
  listAcpSessions: () => Promise<{ sessions: AcpSessionMetadata[] }>
  /** Conversa guardada em memória pelo backend (vazia depois de reiniciar o app). */
  getAcpSessionHistory: (sessionId: string) => Promise<AcpSessionHistory>
  createAcpSession: (request: AcpCreateSessionRequest) => Promise<AcpSessionMetadata>
  resumeAcpSession: (request: AcpResumeSessionRequest) => Promise<AcpSessionMetadata>
  promptAcpSession: (request: AcpSessionPromptRequest) => Promise<AcpSessionPromptResponse>
  setAcpSessionConfig: (request: AcpSetSessionConfigRequest) => Promise<AcpSessionMetadata>
  cancelAcpSession: (sessionId: string) => Promise<AcpSessionMetadata>
  closeAcpSession: (sessionId: string) => Promise<AcpSessionMetadata>
  renameAcpSession: (sessionId: string, title: string) => Promise<AcpSessionMetadata>
  /** Tira a sessão da Mika; o histórico do próprio agente no disco não é tocado. */
  deleteAcpSession: (sessionId: string) => Promise<{ ok: true }>
  /** Mais um pedido para uma conversa cujo agente já saiu; roda em segundo plano e a Mika conta o resultado. */
  continueAcpTask: (sessionId: string, text: string) => Promise<{ ok: true }>
  /** Resposta a `session/request_permission`: opção exata do harness ou cancelamento. */
  resolveAcpPermission: (request: AcpPermissionResponseRequest) => Promise<{ resolved: boolean }>
  /** Arquivos arrastados sobre a janela de Configurações. */
  onAcpFilesDragged: (callback: (payload: AcpFilesDragged) => void) => () => void
  onAcpSessionUpdate: (callback: (payload: AcpSessionUpdatePayload) => void) => () => void
  onAcpPermissionRequest: (callback: (payload: AcpPermissionRequestPayload) => void) => () => void
}
