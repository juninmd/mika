/**
 * A hand and an eye on the real Windows desktop: a window of one flat colour that covers it and counts the
 * clicks it gets, a mouse that Windows itself moves, and the pixels that are on screen. What shows through
 * Mika's window, and what a click through it reaches, is only known from outside of it.
 */
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { artifactPath } from './artifact'

type Point = { x: number; y: number }
export type Box = Point & { width: number; height: number }

const SOURCE = `using System; using System.Collections.Generic; using System.Drawing; using System.Linq; using System.Runtime.InteropServices; using System.Threading; using System.Windows.Forms;
public static class Desk {
  [StructLayout(LayoutKind.Sequential)] public struct R { public int l, t, r, b; }
  [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] static extern void mouse_event(uint flags, int dx, int dy, uint data, UIntPtr extra);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr w, out R r);
  [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr w);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindow(string cls, string title);
  static readonly List<string> clicks = new List<string>();
  static Form form;
  static Bitmap Shot() {
    var b = SystemInformation.VirtualScreen; var i = new Bitmap(b.Width, b.Height);
    using (var g = Graphics.FromImage(i)) g.CopyFromScreen(b.Location, Point.Empty, b.Size);
    return i;
  }
  static void Glide(int x1, int y1, int x2, int y2) {
    for (int i = 1; i <= 30; i++) { SetCursorPos(x1 + (x2 - x1) * i / 30, y1 + (y2 - y1) * i / 30); Thread.Sleep(40); }
  }
  static string Do(string[] a) {
    Func<int, int> n = i => int.Parse(a[i]);
    switch (a[0]) {
      case "move": SetCursorPos(n(1), n(2)); return "ok";
      case "press": mouse_event(2, 0, 0, 0, UIntPtr.Zero); return "ok";
      case "release": mouse_event(4, 0, 0, 0, UIntPtr.Zero); return "ok";
      case "glide": Glide(n(1), n(2), n(3), n(4)); return "ok";
      case "clicks": lock (clicks) { var all = string.Join(" ", clicks); clicks.Clear(); return all; }
      case "area": var s = Screen.PrimaryScreen; return s.Bounds.Width + " " + s.Bounds.Height + " " + s.WorkingArea.Width + " " + s.WorkingArea.Height;
      case "shot": using (var i = Shot()) i.Save(string.Join(" ", a.Skip(1))); return "ok";
      case "pixels": using (var i = Shot()) return string.Join(" ", a.Skip(1).Select(p => { var c = p.Split(','); int x = int.Parse(c[0]), y = int.Parse(c[1]);
        return x < 0 || y < 0 || x >= i.Width || y >= i.Height ? "off" : i.GetPixel(x, y).ToArgb().ToString("x8").Substring(2); }));
      case "window": R r; var w = FindWindow(null, string.Join(" ", a.Skip(1))); if (!GetWindowRect(w, out r)) return "none";
        return r.l + " " + r.t + " " + (r.r - r.l) + " " + (r.b - r.t) + " " + (IsZoomed(w) ? 1 : 0);
    }
    return "unknown";
  }
  public static void Run(string color) {
    form = new Form { FormBorderStyle = FormBorderStyle.None, Text = "Mika E2E backdrop", BackColor = ColorTranslator.FromHtml(color), StartPosition = FormStartPosition.Manual, Bounds = Screen.PrimaryScreen.Bounds };
    form.MouseDown += (o, e) => { lock (clicks) clicks.Add(e.X + "," + e.Y); };
    form.Shown += (o, e) => { form.Activate(); new Thread(() => {
      Console.WriteLine("ready"); string line;
      while ((line = Console.ReadLine()) != null) { try { Console.WriteLine("= " + Do(line.Split(' '))); } catch (Exception x) { Console.WriteLine("! " + x.Message); } }
      Environment.Exit(0);
    }) { IsBackground = true }.Start(); };
    Application.Run(form);
  }
}`

export type WindowsDesktop = Awaited<ReturnType<typeof openWindowsDesktop>>

export async function openWindowsDesktop(color: string) {
  const script = `Add-Type -ReferencedAssemblies System.Windows.Forms,System.Drawing,System.Core -TypeDefinition @'\n${SOURCE}\n'@\n[Desk]::Run('${color}')`
  const child = spawn('powershell', ['-NoProfile', '-STA', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')], {
    stdio: ['pipe', 'pipe', 'inherit'],
  })
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
  const answer = async (): Promise<string> => {
    const { value, done } = await lines.next()
    if (done) throw new Error('the backdrop is gone')
    return value
  }
  while ((await answer()) !== 'ready');
  const ask = async (command: string): Promise<string> => {
    child.stdin.write(`${command}\n`)
    const line = await answer()
    if (!line.startsWith('=')) throw new Error(`${command}: ${line}`)
    return line.slice(2)
  }
  const at = ({ x, y }: Point) => `${Math.round(x)} ${Math.round(y)}`
  return {
    move: (to: Point) => ask(`move ${at(to)}`),
    press: () => ask('press'),
    release: () => ask('release'),
    /** With the button down: slowly enough for the window under it to follow. */
    glide: (from: Point, to: Point) => ask(`glide ${at(from)} ${at(to)}`),
    /** Clicks that reached the backdrop since the last time this was asked. */
    clicks: async () => (await ask('clicks')).split(' ').filter(Boolean),
    screen: async () => {
      const [width, height, workWidth, workHeight] = (await ask('area')).split(' ').map(Number)
      return { width, height, workWidth, workHeight }
    },
    /** `rrggbb` of each point; `off` when it is outside the screen. */
    pixels: async (points: Point[]) => (await ask(`pixels ${points.map(({ x, y }) => `${Math.round(x)},${Math.round(y)}`).join(' ')}`)).split(' '),
    window: async (title: string): Promise<Box & { maximized: boolean }> => {
      const [x, y, width, height, zoomed] = (await ask(`window ${title}`)).split(' ').map(Number)
      return { x, y, width, height, maximized: zoomed === 1 }
    },
    shot: (name: string) => ask(`shot ${artifactPath(name)}`),
    close: () => {
      child.stdin.end()
      child.kill()
    },
  }
}
