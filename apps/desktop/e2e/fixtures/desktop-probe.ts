/**
 * What the operating system itself says, asked without going through Mika: the volume, a picture of the
 * desktop, and a web page that reports what really reached it. A tool that answers `success: true` and
 * does nothing is caught here.
 */
import { execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { artifactPath } from './artifact'

// The first PowerShell of a fresh Windows machine can take more than a minute to start.
const START_LIMIT = 150_000

const run = (command: string, args: string[]): string =>
  execFileSync(command, args, { encoding: 'utf8', timeout: START_LIMIT, stdio: ['ignore', 'pipe', 'pipe'] }).trim()

const powershell = (script: string): string =>
  run('powershell', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')])

/** PNG of the whole desktop, with the app Mika acted on: her own page cannot show that. */
export function captureDesktop(name: string): string {
  const file = artifactPath(name)
  if (process.platform === 'darwin') run('screencapture', ['-x', file])
  else if (process.platform === 'linux') run('import', ['-window', 'root', file])
  else
    powershell(`Add-Type -AssemblyName System.Windows.Forms,System.Drawing
$b=[System.Windows.Forms.SystemInformation]::VirtualScreen
$i=New-Object System.Drawing.Bitmap $b.Width,$b.Height
[System.Drawing.Graphics]::FromImage($i).CopyFromScreen($b.Location,[System.Drawing.Point]::Empty,$b.Size)
$i.Save('${file}')`)
  return file
}

const WINDOWS_VOLUME = `Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
[Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IVol { int a(); int b(); int c(); int d(); int e(float l, Guid g); int f(); int GetScalar(out float l); int h(); int i(); int j(); int k(); int l(); int GetMute(out bool m); }
[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IDev { int Activate(ref Guid id, int ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o); }
[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IEnum { int a(); int GetDefault(int flow, int role, out IDev d); }
[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class Enumerator {}
public static class Vol { public static string Read() {
  IDev d; Marshal.ThrowExceptionForHR(((IEnum)new Enumerator()).GetDefault(0,1,out d));
  Guid id = typeof(IVol).GUID; object o; Marshal.ThrowExceptionForHR(d.Activate(ref id,23,IntPtr.Zero,out o));
  float l; bool m; ((IVol)o).GetScalar(out l); ((IVol)o).GetMute(out m);
  return Math.Round(l*100) + " " + (m ? "muted" : "on"); } }
'@
[Vol]::Read()`

export type Volume = { level: number; muted: boolean }

/** The system volume, or `null` on a machine with no sound output. */
export function systemVolume(): Volume | null {
  try {
    if (process.platform === 'win32') {
      const [level, state] = powershell(WINDOWS_VOLUME).split(' ')
      return { level: Number(level), muted: state === 'muted' }
    }
    if (process.platform === 'darwin') {
      const [level, muted] = run('osascript', [
        '-e',
        'set v to get volume settings',
        '-e',
        '(output volume of v as text) & " " & (output muted of v as text)',
      ]).split(' ')
      return level === 'missing' ? null : { level: Number(level), muted: muted === 'true' }
    }
    const level = /(\d+)%/.exec(run('pactl', ['get-sink-volume', '@DEFAULT_SINK@']))?.[1]
    return { level: Number(level), muted: run('pactl', ['get-sink-mute', '@DEFAULT_SINK@']).endsWith('yes') }
  } catch {
    return null
  }
}

const PAGE = `<!doctype html><meta charset="utf-8"><title>Homologacao da Mika</title>
<style>body{font:28px sans-serif;margin:24px;height:4000px;background:#fdf2f8;color:#3b0764}button,input{font:inherit;padding:16px 28px;margin:12px 0;display:block}#log{position:fixed;top:24px;right:24px}</style>
<h1>Homologação da Mika</h1>
<button onclick="tell('clicked')">Confirmar pedido</button>
<label>Recado <input aria-label="Recado" oninput="tell('typed:'+this.value)"></label>
<p id="log">Nada aconteceu ainda</p>
<script>
// Two frames later the text is on screen: what is reported is what a picture shows.
const painted = (then) => requestAnimationFrame(() => requestAnimationFrame(then))
const tell = (what) => { document.getElementById('log').textContent = what; painted(() => fetch('/event', { method: 'POST', body: what })) }
let scrolled = false
addEventListener('scroll', () => { if (!scrolled) { scrolled = true; tell('scrolled') } })
tell('opened')
</script>`

export type ReportingPage = { url: string; events: string[]; close: () => Promise<void> }

/** A page on loopback that posts back each thing done to it. */
export async function startReportingPage(): Promise<ReportingPage> {
  const events: string[] = []
  const server = createServer((request, response) => {
    if (request.method !== 'POST') {
      response.setHeader('content-type', 'text/html; charset=utf-8')
      response.end(PAGE)
      return
    }
    let body = ''
    request.on('data', (chunk) => (body += chunk))
    request.on('end', () => {
      events.push(body)
      response.end()
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`,
    events,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve())
        server.closeAllConnections()
      }),
  }
}
