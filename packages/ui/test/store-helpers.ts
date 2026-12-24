import { afterEach, vi } from 'vitest'
import { brokerFor } from '../src/state/approvals'
import { SayaStore } from '../src/state/store'

const stores: SayaStore[] = []

/** A store that is stopped after the test. */
export const make = (client: ConstructorParameters<typeof SayaStore>[0]) => {
    const store = new SayaStore(client)
    stores.push(store)
    return store
}

afterEach(() => {
    for (const store of stores.splice(0)) store.stop()
})

export const until = (check: () => unknown) => vi.waitFor(check, { timeout: 2000 })

/** What the mounted shell does: the client's approvals go to its broker, which the test answers. */
export const attachApprovals = (client: ConstructorParameters<typeof SayaStore>[0]) => {
    const broker = brokerFor(client)
    client.onPermissionRequest(broker.handler)
    return broker
}

/** Starts the store and opens a chat, for tests that act on an open session. */
export async function begin(store: SayaStore, folder = '/w'): Promise<void> {
    await store.start(folder)
    await store.newSession()
}
