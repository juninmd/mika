/** Tabs that are a working screen, not a settings form: they fill the window and scroll inside. */
const WORKSPACE_TABS = new Set(['acp'])

export function isWorkspaceTab(tabId: string | null | undefined): boolean {
  return Boolean(tabId && WORKSPACE_TABS.has(tabId))
}
