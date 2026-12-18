import { describe, expect, it } from 'vitest'
import { findSetupProblems } from '../setup-check.mts'

describe('setup check', () => {
  it('names the Linux libraries pkg-config cannot find', () => {
    const has = (cmd: string, args: string[]) =>
      cmd !== 'pkg-config' || args[0] === '--version' || args[1] !== 'webkit2gtk-4.1'
    expect(findSetupProblems('linux', has, () => 'rustc 99.0.0').join('\n')).toContain('webkit2gtk-4.1')
  })

  it('reports a missing Rust toolchain on every platform', () => {
    expect(findSetupProblems('win32', () => false).join('\n')).toContain('Rust ausente')
  })

  it('does not probe pkg-config outside Linux', () => {
    expect(
      findSetupProblems(
        'darwin',
        () => true,
        () => 'rustc 99.0.0',
      ).join('\n'),
    ).not.toContain('pkg-config')
  })

  it('flags a rustc below the manifest floor', () => {
    expect(
      findSetupProblems(
        'darwin',
        () => true,
        () => 'rustc 1.0.0',
      ).join('\n'),
    ).toContain('abaixo do piso')
  })

  it('checks the patch segment of the manifest floor', () => {
    const output = findSetupProblems(
      'darwin',
      () => true,
      () => 'rustc 1.100.0 (abc 2026-01-01)',
    ).join('\n')
    expect(output).toContain('rustc 1.100.0 abaixo do piso 1.100.1')
  })

  it('accepts a rustc exactly at the manifest floor', () => {
    const output = findSetupProblems(
      'darwin',
      () => true,
      () => 'rustc 1.100.1 (abc 2026-01-01)',
    ).join('\n')
    expect(output).not.toContain('abaixo do piso')
  })
})
