import { spawn } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
const scripts = path.resolve('apps/desktop/src-tauri/src/modules/mcp/own_browser_tabs.cjs')
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const out = path.resolve('probe-out'); fs.mkdirSync(out, { recursive: true })
let seen = ''
const page = (c) => `<title>Login</title><body style="font:28px sans-serif;padding:60px"><h1>${c.includes('sess=1') ? 'Logado' : 'Deslogado'}</h1><p>cookie com validade: ${c.includes('persist=1') ? 'mantido' : 'perdido'}</p><p>cookie de sessao: ${c.includes('sess=1') ? 'mantido' : 'perdido'}</p>`
const srv = http.createServer((q, r) => {
  let c = q.headers.cookie ?? ''
  if (q.url === '/login') { r.setHeader('set-cookie', ['persist=1; Max-Age=8640000; Path=/', 'sess=1; Path=/']); c = 'persist=1; sess=1' }
  if (q.url !== '/favicon.ico') seen = c || '(none)'
  r.setHeader('content-type', 'text/html'); r.end(page(c))
}).listen(0)
const url = `http://localhost:${srv.address().port}`
async function start(cwd, env, profiles) {
  const c = spawn('npx', ['-y', '@playwright/mcp@latest'], { cwd, shell: process.platform === 'win32', env: { ...process.env, ...env, PWMCP_PROFILES_DIR_FOR_TEST: profiles }, stdio: ['pipe', 'pipe', 'inherit'] })
  let buf = '', n = 0; const pending = {}
  c.stdout.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1); pending[m.id]?.(m) } })
  const call = (method, params) => new Promise((r) => { pending[++n] = r; c.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: n, method, params })}\n`) })
  await call('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'mika', version: '1' } })
  c.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n')
  const tool = async (name, args = {}) => { const r = await call('tools/call', { name, arguments: args }); if (r.result?.isError) console.log(r.result.content[0].text.slice(0, 500)); return r.result?.content ?? [] }
  return { c, tool }
}
async function scenario(name, first, second, env) {
  const profiles = fs.mkdtempSync(path.join(os.tmpdir(), 'prof-'))
  const a = await start(first, env, profiles)
  await a.tool('browser_navigate', { url: `${url}/login` }); await wait(300)
  a.c.stdin.end(); await wait(4000); seen = ''
  const b = await start(second, env, profiles)
  await b.tool('browser_navigate', { url }); const cookies = seen
  const tabs = (await b.tool('browser_tabs', { action: 'list' }))[0]?.text
  const shot = (await b.tool('browser_take_screenshot', {})).find((x) => x.type === 'image')
  if (shot) fs.writeFileSync(path.join(out, `${name}.png`), Buffer.from(shot.data, 'base64'))
  b.c.stdin.end(); await wait(2500)
  console.log(JSON.stringify({ name, cookies, profiles: fs.readdirSync(profiles), tabs }))
}
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'mika-'))
const config = path.join(work, 'config.json')
fs.writeFileSync(config, JSON.stringify({ browser: { launchOptions: { args: ['--restore-last-session'] }, initPage: [scripts] } }))
const sys = process.platform === 'win32' ? 'C:\\Windows\\System32' : '/var'
await scenario('antes-outra-pasta', sys, os.homedir(), {})
await scenario('antes-mesma-pasta', sys, sys, {})
await scenario('depois', work, work, { PLAYWRIGHT_MCP_CONFIG: config })
process.exit()
