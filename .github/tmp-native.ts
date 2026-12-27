import { execFile, execFileSync, spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { appBinaryPath } from '../apps/desktop/e2e/fixtures/app-binary'
import { startFakeOllama } from '../apps/desktop/e2e/fixtures/fake-ollama-server'
import { legalAccepted } from '../apps/desktop/e2e/fixtures/legal-accepted'

const out = process.argv[2] as string
const win = process.platform === 'win32'
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const exec = promisify(execFile)
const run = async (cmd: string, args: string[]) => {
  try {
    return (await exec(cmd, args, { encoding: 'utf8', timeout: 60_000 })).stdout.trim()
  } catch (error) {
    console.log(`FAILED ${cmd}: ${String(error).slice(0, 600)}`)
    return ''
  }
}
const USER32 = `
Add-Type -AssemblyName System.Windows.Forms,System.Drawing
Add-Type @'
using System; using System.Text; using System.Runtime.InteropServices;
public struct R { public int L, T, Rt, B; }
public class U {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr FindWindow(string c, string t);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out R r);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(int f, int x, int y, int d, int e);
}
'@
[void][U]::SetProcessDPIAware()
function Click($x, $y) { [void][U]::SetCursorPos($x, $y); Start-Sleep -Milliseconds 200; [U]::mouse_event(2,0,0,0,0); [U]::mouse_event(4,0,0,0,0) }
$w = [U]::FindWindow([NullString]::Value, 'Mika widgets'); $m = [U]::FindWindow([NullString]::Value, 'Mika')
$r = New-Object R; [void][U]::GetWindowRect($w, [ref]$r)
`
const ps = (script: string) => run('powershell', ['-NoProfile', '-Command', `${USER32}\n${script}`])
const osa = (script: string) => run('osascript', ['-e', script])

let shots = 0
const shot = async (name: string) => {
  const file = join(out, `${String(++shots).padStart(2, '0')}-${name}.png`)
  if (win)
    await ps(
      `$b=[Windows.Forms.SystemInformation]::VirtualScreen; $i=New-Object Drawing.Bitmap $b.Width,$b.Height; [Drawing.Graphics]::FromImage($i).CopyFromScreen($b.Location,[Drawing.Point]::Empty,$b.Size); $i.Save('${file}')`,
    )
  else await run('screencapture', ['-x', file])
}
const state = async (when: string) =>
  console.log(
    when,
    win
      ? await ps(
          `$s=New-Object Text.StringBuilder 200; [void][U]::GetWindowText([U]::GetForegroundWindow(), $s, 200); "widgets visible=$([U]::IsWindowVisible($w)) rect=$($r.L),$($r.T),$($r.Rt),$($r.B) foreground=$s"`,
        )
      : (await osa(
          'tell application "System Events" to get {name, position, size} of every window of (every process whose visible is true)',
        )) +
          ' front=' +
          (await osa('tell application "System Events" to get name of first process whose frontmost is true')),
  )
async function say(text: string, after = '') {
  if (win) {
    await ps(
      `[void][U]::SetForegroundWindow($m); Start-Sleep -Milliseconds 500; [Windows.Forms.SendKeys]::SendWait('^ ')`,
    )
    await wait(3000)
    await shot('composer')
    await ps(`Set-Clipboard -Value ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${Buffer.from(text).toString('base64')}'))); [Windows.Forms.SendKeys]::SendWait('^v'); Start-Sleep -Milliseconds 1200; [Windows.Forms.SendKeys]::SendWait('{ENTER}')
${after}`)
  } else {
    await osa('tell application "System Events" to set frontmost of (first process whose name contains "mika") to true')
    await wait(800)
    await osa('tell application "System Events" to key code 40 using {command down, shift down}')
    await wait(3000)
    await shot('composer')
    execFileSync('pbcopy', { input: text, env: { ...process.env, LC_ALL: 'en_US.UTF-8' } })
    await osa('tell application "System Events" to keystroke "v" using command down')
    await wait(1200)
    await osa('tell application "System Events" to key code 36')
    await osa('tell application "TextEdit" to activate')
  }
}

const main = async () => {
  mkdirSync(out, { recursive: true })
  const llm = await startFakeOllama()
  const profile = mkdtempSync(join(tmpdir(), 'mika-native-'))
  const config = {
    app: { locale: 'pt-BR' },
    character: { quietHoursStart: 0, quietHoursEnd: 0, proactiveness: 0 },
    setup: { wizardCompleted: true },
    legal: legalAccepted(),
    telemetry: { optInShown: true },
    llm: { provider: 'ollama', model: 'fake-model' },
    apiKeys: { ollamaBaseUrl: llm.baseUrl },
    ...(win ? {} : { shortcuts: { toggleInput: 'CommandOrControl+Shift+K' } }),
    voice: { ttsEnabled: false },
    brain: { enabled: true, yoloMode: true },
    'computer-use': { enabled: true },
    vision: { enabled: false },
  }
  writeFileSync(join(profile, 'config.json'), JSON.stringify(config))
  if (win) await run('powershell', ['-NoProfile', '-Command', 'Set-DisplayResolution -Width 1600 -Height 900 -Force'])
  const app = spawn(appBinaryPath, [`--user-data-dir=${profile}`], {
    env: {
      ...process.env,
      MIKA_PROFILE_DIR: profile,
      HTTP_PROXY: 'http://127.0.0.1:9',
      HTTPS_PROXY: 'http://127.0.0.1:9',
      NO_PROXY: '127.0.0.1,localhost,.localhost',
    },
    stdio: 'inherit',
  })
  await wait(30_000)
  await shot('start')
  if (win) {
    spawn('notepad.exe', [], { stdio: 'ignore' })
    await wait(4000)
  }
  const front = `[void][U]::SetForegroundWindow([U]::FindWindow('Notepad', [NullString]::Value))`
  await say('manda um WhatsApp pro número de teste dizendo que chego em 10 minutos', front)
  for (let i = 0; i < 12; i++) await state('draft, notepad must stay in front')
  await shot('draft')
  if (win) {
    await ps(
      `Click (($r.L + $r.Rt) / 2) ($r.T + 175); Start-Sleep -Milliseconds 800; [Windows.Forms.SendKeys]::SendWait('{END} ok')`,
    )
    await wait(1000)
    await shot('typed')
    await state('typed')
  }
  await say('abre a calculadora, abaixa o volume e abre o example.com', front)
  for (let i = 0; i < 22; i++) {
    await state('actions')
    await shot('actions')
  }
  const asked = llm.requests.filter((r) => JSON.stringify(r.body).includes('manda um WhatsApp')).length
  console.log('requests that carried the second sentence:', asked, 'app alive:', app.exitCode === null)
  app.kill()
  process.exit(asked > 0 ? 0 : 1)
}
void main()
