import type { AcpSessionMetadata } from '@mika/sdk/contracts'
import { getElectronApi } from '../../src/lib/shell-api'
import { useAcpStore } from '../../src/store/useAcpStore'

type Perform = (task: () => Promise<void>) => Promise<boolean>

/** Changes to Mika's own record of a session; the agent is not told about them. */
export const sessionEdits = (perform: Perform) => ({
  renameSession: (session: AcpSessionMetadata, title: string) =>
    perform(async () => {
      const meta = await getElectronApi().runtime.renameAcpSession(session.id, title)
      useAcpStore.getState().upsertSession(meta)
    }),
  deleteSession: (session: AcpSessionMetadata) =>
    perform(async () => {
      await getElectronApi().runtime.deleteAcpSession(session.id)
      useAcpStore.getState().removeSession(session.id)
    }),
})
