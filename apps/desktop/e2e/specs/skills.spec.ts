import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { clickDockButton } from '../fixtures/dock'
import { expect, test } from '../fixtures/tauri-app'

// Skills: a folder with SKILL.md is listed in the prompt (id + description only), the model loads
// the body with the `skill` tool, and an MCP server's prompt shows up as `mcp:<server>/<prompt>`.
type Runtime = {
  sendChatMessage(text: string): Promise<{ content: string }>
  saveSetting(path: string, value: unknown): Promise<unknown>
  saveMcpServer(payload: { name: string; spec: Record<string, unknown> }): Promise<{ ok: boolean; error?: string }>
  getSkills(): Promise<{ skills: { id: string; error: string | null; source: { kind: string } }[] }>
}

type ChatBody = { tools?: { function?: { name?: string } }[]; messages?: { role?: string; content?: unknown }[] }

const runtime = (page: Page) =>
  page.evaluateHandle(() => (window as unknown as { electronAPI: { runtime: Runtime } }).electronAPI.runtime)

const SKILL = `---
name: dica-de-boss
description: Estrategia para derrotar chefes dificeis em jogos
---

SKILL_LOCAL_CORPO: estude o padrao de ataque antes de atacar.
`

async function openMcpSettings(page: Page): Promise<Page> {
  const settingsPromise = page.context().waitForEvent('page')
  await clickDockButton(page, 'Configurações')
  const settings = await settingsPromise
  await settings.waitForLoadState('domcontentloaded')
  await settings.getByLabel('Abrir paleta de comandos').click()
  await settings.getByLabel('Buscar configurações').fill('MCP')
  await settings.keyboard.press('Enter')
  return settings
}

test('skills from a folder and from an MCP server are listed, offered to the model and loadable', async ({
  app,
  llm,
  profile,
}) => {
  test.setTimeout(300_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  const api = await runtime(page)

  const dir = join(profile.userDataDir, 'skills', 'dica-de-boss')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'SKILL.md'), SKILL)
  mkdirSync(join(profile.userDataDir, 'skills', 'quebrada'), { recursive: true })
  writeFileSync(join(profile.userDataDir, 'skills', 'quebrada', 'SKILL.md'), 'sem cabecalho')

  await api.evaluate((r) => r.saveSetting('mcp.enabled', true))
  const server = join(__dirname, '..', 'fixtures', 'fake-mcp-prompts-server.mjs')
  const saved = await api.evaluate((r, script) => r.saveMcpServer({ name: 'e2e-prompts', spec: { command: 'node', args: [script] } }), server)
  expect(saved.ok, JSON.stringify(saved)).toBe(true)

  await expect
    .poll(async () => (await api.evaluate((r) => r.getSkills())).skills.map((skill) => skill.id), { timeout: 60_000 })
    .toEqual(['dica-de-boss', 'quebrada', 'mcp:e2e-prompts/resumo'])
  const listed = (await api.evaluate((r) => r.getSkills())).skills
  expect(listed.find((skill) => skill.id === 'quebrada')?.error, 'an invalid SKILL.md says why').toContain('front matter')

  const chatBodies = () => llm.requests.filter((request) => request.path === '/api/chat').map((r) => r.body as ChatBody)
  const toolNames = (body: ChatBody) => (body.tools ?? []).map((tool) => tool.function?.name ?? '')
  const toolResults = (body: ChatBody) => (body.messages ?? []).filter((m) => m.role === 'tool').map((m) => JSON.stringify(m.content))

  await api.evaluate((r) => r.sendChatMessage('HOMOLOGA_SKILL: como derroto o chefe final?'))
  const first = chatBodies().find((body) => JSON.stringify(body.messages).includes('HOMOLOGA_SKILL: como') && toolNames(body).includes('skill'))
  expect(first, 'the skill tool is offered to the model').toBeDefined()
  // The per-turn context (where the listing goes) rides in the user message, so look at every message.
  const system = JSON.stringify(first?.messages)
  expect(system.includes('dica-de-boss: Estrategia para derrotar chefes'), 'the prompt lists the skill by id and description').toBe(true)
  expect(system.includes('SKILL_LOCAL_CORPO'), 'the prompt carries only the listing, never the body').toBe(false)
  expect(system.includes('quebrada'), 'a broken skill is never offered').toBe(false)
  const afterLoad = chatBodies().find((body) => toolResults(body).some((text) => text.includes('SKILL_LOCAL_CORPO')))
  expect(afterLoad, 'the loaded body reaches the model as a tool result').toBeDefined()

  await api.evaluate((r) => r.sendChatMessage('HOMOLOGA_SKILL_MCP: resume o chefe final'))
  const afterMcp = chatBodies().find((body) => toolResults(body).some((text) => text.includes('MCP_SKILL_CORPO: resuma o chefe final')))
  expect(afterMcp, 'the MCP prompt arrives with its argument applied').toBeDefined()
  expect(JSON.stringify(afterMcp?.messages), 'third-party text is marked as such').toContain('third-party MCP server')

  const settings = await openMcpSettings(page)
  const heading = settings.getByRole('heading', { name: 'Skills' })
  await heading.scrollIntoViewIfNeeded()
  await expect(settings.getByText('dica-de-boss')).toBeVisible()
  await expect(settings.getByText('MCP · e2e-prompts')).toBeVisible()
  await expect(settings.getByText('Inválida')).toBeVisible()
  await settings.screenshot({ path: artifactPath('skills-settings.png') })

  writeArtifact('skills', {
    listed: listed.map((skill) => `${skill.id}${skill.error ? ' (invalid)' : ''}`),
    toolOffered: true,
    localBodyDelivered: true,
    mcpBodyDelivered: true,
  })
})
