/**
 * Mika joins as a guest, so the libraries for paid accounts and Realms are not installed (`overrides` in
 * `pnpm-workspace.yaml`). `minecraft-protocol` still asks for them when it loads: this is what it gets, in the bundle
 * (`apps/desktop/build/build-minecraft.mts`) and in the homologation.
 */
export const PAID_ACCOUNT_LIBRARIES = /^(prismarine-auth|prismarine-realms|yggdrasil)$/
export const PAID_ACCOUNT_STAND_IN = `module.exports = {
  server: () => ({ join: (...args) => args.at(-1)(new Error('paid accounts are not supported')) }),
}`
