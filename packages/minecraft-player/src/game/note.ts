/** For the log of the app: the Rust side reads stderr, and stdout belongs to the protocol. */
export function note(where: string, error: unknown): void {
  process.stderr.write(`${where}: ${error instanceof Error ? error.message : String(error)}\n`)
}
