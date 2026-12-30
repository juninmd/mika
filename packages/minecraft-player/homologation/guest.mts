import { registerHooks } from 'node:module'
import { PAID_ACCOUNT_LIBRARIES, PAID_ACCOUNT_STAND_IN } from '../paid-accounts.mts'

registerHooks({
  resolve: (name, context, next) =>
    PAID_ACCOUNT_LIBRARIES.test(name)
      ? { url: `absent:${name}`, format: 'commonjs', shortCircuit: true }
      : next(name, context),
  load: (url, context, next) =>
    url.startsWith('absent:')
      ? { source: PAID_ACCOUNT_STAND_IN, format: 'commonjs', shortCircuit: true }
      : next(url, context),
})
