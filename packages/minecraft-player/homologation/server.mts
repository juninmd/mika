import { type ChildProcess, spawn } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

/** Mojang's own server, in a folder of its own, on this computer only. */
export class RealServer {
  private log = ''

  private constructor(
    private readonly child: ChildProcess,
    private readonly folder: string,
    readonly port: number,
  ) {}

  static async start(jar: string, java: string, port: number, onlineMode: boolean): Promise<RealServer> {
    const folder = mkdtempSync(join(tmpdir(), 'mika-minecraft-'))
    writeFileSync(join(folder, 'eula.txt'), 'eula=true')
    const properties = {
      'server-ip': '127.0.0.1',
      'server-port': port,
      'online-mode': onlineMode,
      'level-type': 'minecraft\\:flat',
      'generate-structures': false,
      'spawn-protection': 0,
      'view-distance': 6,
      difficulty: 'normal',
      gamemode: 'survival',
      'pause-when-empty-seconds': 0,
    }
    writeFileSync(
      join(folder, 'server.properties'),
      Object.entries(properties)
        .map((pair) => pair.join('='))
        .join('\n'),
    )
    const child = spawn(java, ['-Xmx1G', '-jar', resolve(jar), 'nogui'], {
      cwd: folder,
      stdio: ['pipe', 'pipe', 'pipe'],
    })
    const server = new RealServer(child, folder, port)
    child.stdout?.on('data', (chunk) => {
      server.log += chunk
    })
    await server.waitFor(/Done \(/, 90_000)
    return server
  }

  run(...commands: string[]): void {
    for (const command of commands) this.child.stdin?.write(`${command}\n`)
  }

  async waitFor(pattern: RegExp, limitMs: number): Promise<void> {
    const until = Date.now() + limitMs
    while (!pattern.test(this.log)) {
      if (Date.now() > until || this.child.exitCode !== null)
        throw new Error(`server: no ${pattern}\n${this.log.slice(-1500)}`)
      await new Promise((done) => setTimeout(done, 200))
    }
  }

  said(pattern: RegExp): boolean {
    return pattern.test(this.log)
  }

  async close(): Promise<void> {
    const over = new Promise((done) => this.child.once('exit', done))
    this.run('stop')
    const timer = setTimeout(() => this.child.kill('SIGKILL'), 15_000)
    await over
    clearTimeout(timer)
    rmSync(this.folder, { recursive: true, force: true })
  }
}
