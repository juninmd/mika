import type { Page } from '@playwright/test'
import { writeArtifact } from '../fixtures/artifact'
import { captureDesktop, startReportingPage, systemVolume } from '../fixtures/desktop-probe'
import { onStage } from '../fixtures/stage'
import { callE2eHook, expect, test } from '../fixtures/tauri-app'
import { shootWidgets, widgetsWindow } from '../fixtures/widgets-window'

// What Mika does on the computer, against the real desktop of each system: no fake app, no fake input.
type Element = { name: string; value?: string; role?: string; x?: number; y?: number }
type Result = {
  success: boolean
  error?: string
  errorCode?: string
  elements?: Element[]
  before?: number
  after?: number
  muted?: boolean
}

/** Runs a tool as the app does, answering the approval dialog the way the user would. */
async function toolRunner(page: Page) {
  await page.evaluate(() => {
    const { runtime } = (window as never as { electronAPI: { runtime: Record<string, (...args: unknown[]) => unknown> } })
      .electronAPI
    runtime.onToolApprovalRequest((request: { toolCallId: string }) =>
      runtime.sendToolApprovalResponse(request.toolCallId, true, 'once'),
    )
    return runtime.saveSetting('computer-use.enabled', true)
  })
  const steps: Array<{ tool: string; args: unknown; success: boolean; errorCode?: string; error?: string; ms: number }> = []
  const run = async (tool: string, args: Record<string, unknown>): Promise<Result> => {
    const started = Date.now()
    const result = await page.evaluate(
      ([name, input]) =>
        (
          window as never as { electronAPI: { runtime: { executeTool: (n: unknown, a: unknown) => Promise<unknown> } } }
        ).electronAPI.runtime.executeTool(name, input),
      [tool, args] as const,
    ) as Result
    steps.push({ tool, args, success: result.success, errorCode: result.errorCode, error: result.error, ms: Date.now() - started })
    console.log(`${process.platform} ${tool} ${JSON.stringify(args)} -> ${JSON.stringify(result).slice(0, 1500)}`)
    return result
  }
  return { run, steps }
}

/** The part the model does: the user says "7", the window calls it "Seven". */
function named(elements: Element[], ...names: string[]): string {
  const found = names.find((name) => elements.some((element) => element.name.toLowerCase() === name.toLowerCase()))
  if (!found) throw new Error(`none of ${names.join('/')} in ${elements.map((element) => element.name).join(' | ')}`)
  return found
}

/** Where her body is on the screen, learned from the pointer: moves it to `inside`, a point of her window. */
async function herBodyOnScreen(page: Page, run: (tool: string, args: Record<string, unknown>) => Promise<Result>, inside: { x?: number; y?: number }) {
  await page.evaluate(() => {
    type Pointer = { x: number; y: number; insideX: number; insideY: number }
    const target = window as never as { __origin?: { x: number; y: number }; electronAPI: { shell: { window: { onMouseMove: (listener: (at: Pointer) => void) => void } } } }
    target.electronAPI.shell.window.onMouseMove((at) => {
      target.__origin = { x: at.x - at.insideX, y: at.y - at.insideY }
    })
  })
  expect(await run('computer', { action: 'move', ...inside })).toMatchObject({ success: true })
  const origin = () => page.evaluate(() => (window as never as { __origin?: { x: number; y: number } }).__origin)
  await expect.poll(origin, { message: 'the site is under the see-through part of her window' }).toBeTruthy()
  const [corner, body] = [await origin(), await onStage(page)]
  return { x: Math.round((corner?.x ?? 0) + body.x), y: Math.round((corner?.y ?? 0) + body.y) }
}

const shows = (elements: Element[] | undefined, text: string) =>
  Boolean(elements?.some((element) => (element.value ?? element.name).replace(/[^\d]/g, '') === text))

test('opens the calculator, clicks its keys by name and reads the result', async ({ app }) => {
  test.setTimeout(420_000)
  const { run, steps } = await toolRunner(await app.firstWindow())
  const window = 'Calc'

  expect(await run('desktop', { action: 'launch', target: 'calculator' })).toMatchObject({ success: true })
  const listed = await run('computer', { action: 'find', window })
  expect(listed.success, JSON.stringify(listed)).toBe(true)
  const keys = listed.elements ?? []
  const names = [
    named(keys, '7', 'Seven'),
    named(keys, '×', 'Multiply', 'Multiplication'),
    named(keys, '6', 'Six'),
    named(keys, '=', 'Equals', 'Equal', 'Solve'),
  ]
  expect(await run('computer', { action: 'click_element', names, window })).toMatchObject({ success: true })
  await expect
    .poll(async () => shows((await run('computer', { action: 'find', window })).elements, '42'), { timeout: 20_000 })
    .toBe(true)
  captureDesktop(`computer-control-calculator-${process.platform}.png`)

  // Same sum by keyboard: the window has to come to the front first, or the digits land somewhere else.
  expect(await run('pc_control', { action: 'focus_window', title: window })).toMatchObject({ success: true })
  expect(await run('computer', { action: 'key', combo: 'escape', window })).toMatchObject({ success: true })
  expect(await run('computer', { action: 'type_text', text: '9*9', window })).toMatchObject({ success: true })
  expect(await run('computer', { action: 'key', combo: 'enter', window })).toMatchObject({ success: true })
  await expect
    .poll(async () => shows((await run('computer', { action: 'find', window })).elements, '81'), { timeout: 20_000 })
    .toBe(true)
  captureDesktop(`computer-control-keyboard-${process.platform}.png`)
  writeArtifact(`computer-control-calculator-${process.platform}`, { steps })
})

test('closes the program the card of the memory offers to close', async ({ app }) => {
  test.setTimeout(420_000)
  const page = await app.firstWindow()
  const { run, steps } = await toolRunner(page)
  type Windows = { data?: { windows: Array<{ title: string; processName: string }> } }
  const calculator = async () =>
    ((await run('desktop', { action: 'window' })) as Windows).data?.windows.find(({ title, processName }) => /calc/i.test(title + processName))

  expect(await run('desktop', { action: 'launch', target: 'calculator' })).toMatchObject({ success: true })
  await expect.poll(calculator, { timeout: 60_000 }).toBeTruthy()
  const name = (await calculator())?.processName
  captureDesktop(`live-cards-close-1-${process.platform}.png`)
  // A machine really out of memory is not something a test can ask for: the alert comes in by the event bus.
  await callE2eHook(page, 'publish-event', {
    eventKey: 'hardware:alert',
    payload: { level: 'warning', free: '1.1 GB', total: '16.0 GB', usedPercent: 93, top: [{ name, memory: '9.8 GB' }], closable: name },
  })
  const widgets = await widgetsWindow(page)
  const memory = widgets.locator('[data-widget="own:memory"]')
  await shootWidgets(widgets, `live-cards-close-2-${process.platform}`)
  await memory.getByRole('button', { name: `Fechar ${name}` }).click()
  await expect(memory).toBeHidden({ timeout: 60_000 })
  await expect.poll(calculator, { timeout: 30_000, message: 'the program really left' }).toBeUndefined()
  captureDesktop(`live-cards-close-3-${process.platform}.png`)
  writeArtifact(`live-cards-close-${process.platform}`, { closed: name, steps })
})

test('opens a site in the browser, presses its button, types and scrolls', async ({ app }) => {
  test.setTimeout(420_000)
  const page = await app.firstWindow()
  const { run, steps } = await toolRunner(page)
  const site = await startReportingPage()
  const window = 'Homologacao da Mika'
  try {
    expect(await run('desktop', { action: 'launch', target: site.url })).toMatchObject({ success: true })
    await expect.poll(() => site.events, { timeout: 60_000 }).toContain('opened')
    // A browser opened for the first time runs the page before it shows the window.
    await expect.poll(async () => (await run('computer', { action: 'find', window })).success, { timeout: 60_000 }).toBe(true)

    expect(
      await run('computer', { action: 'click_element', name: 'Confirmar pedido', role: 'button', window }),
    ).toMatchObject({ success: true })
    await expect.poll(() => site.events).toContain('clicked')
    captureDesktop(`computer-control-browser-${process.platform}.png`)

    const field = (await run('computer', { action: 'find', name: 'Recado', role: 'edit', window })).elements?.[0]
    expect(field?.x, JSON.stringify(field)).toBeDefined()

    // The page is under her window: her body keeps the click from it, the empty glass around her does not.
    const body = await herBodyOnScreen(page, run, { x: field?.x, y: field?.y })
    expect(await run('computer', { action: 'move', ...body })).toMatchObject({ success: true })
    // On a PC this takes a frame or two. A CI machine draws her without a GPU, and there a frame can take seconds.
    await expect(page.locator('body')).toHaveAttribute('data-click-through', 'false', { timeout: 60_000 })
    // The native window takes the change a moment later. Without this wait a click that lands on her can still slip through.
    await page.waitForTimeout(1_000)
    expect(await run('computer', { action: 'click', ...body })).toMatchObject({ success: false, errorCode: 'own_window' })
    // One click is enough on a PC: only a machine that slow needs another, and so does the scroll below.
    await expect
      .poll(async () => (await run('computer', { action: 'click', x: field?.x, y: field?.y })).success, { timeout: 60_000 })
      .toBe(true)
    expect(await run('computer', { action: 'type_text', text: 'Olá, ação!', window })).toMatchObject({ success: true })
    await expect.poll(() => site.events).toContain('typed:Olá, ação!')
    captureDesktop(`computer-control-typed-${process.platform}.png`)

    const below = { x: field?.x, y: (field?.y ?? 0) + 120 }
    await expect
      .poll(async () => (await run('computer', { action: 'scroll', direction: 'down', amount: 5, ...below })).success, { timeout: 60_000 })
      .toBe(true)
    await expect.poll(() => site.events).toContain('scrolled')
    captureDesktop(`computer-control-scrolled-${process.platform}.png`)
  } finally {
    await site.close()
  }
  writeArtifact(`computer-control-browser-${process.platform}`, { steps, events: site.events })
})

test('sets, lowers and mutes the volume of the system', async ({ app }) => {
  test.setTimeout(420_000)
  const { run, steps } = await toolRunner(await app.firstWindow())
  const start = systemVolume()
  if (start === null) {
    // Never a success the user cannot hear.
    expect(await run('pc_control', { action: 'volume', direction: 'down' })).toMatchObject({ success: false })
    writeArtifact(`computer-control-volume-${process.platform}`, { steps, start })
    test.info().annotations.push({ type: 'no-audio', description: 'this machine has no sound output' })
    return
  }

  const readings = [start]
  const reading = () => {
    const now = systemVolume()
    if (now) readings.push(now)
    return now
  }
  expect(await run('pc_control', { action: 'volume', level: 60 })).toMatchObject({ success: true, after: 60 })
  expect(reading()?.level).toBe(60)
  expect(await run('pc_control', { action: 'volume', direction: 'down' })).toMatchObject({ success: true, before: 60, after: 50 })
  expect(reading()?.level).toBe(50)
  expect(await run('pc_control', { action: 'volume', direction: 'mute' })).toMatchObject({ success: true, muted: true })
  expect(reading()?.muted).toBe(true)
  expect(await run('pc_control', { action: 'volume', direction: 'unmute' })).toMatchObject({ success: true, muted: false })
  expect(reading()).toEqual({ level: 50, muted: false })
  writeArtifact(`computer-control-volume-${process.platform}`, { steps, readings })
})
