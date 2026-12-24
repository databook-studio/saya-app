import { act, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { scriptedSetup } from '../../test/fake-engine'
import { storeFor, useApprovals, useSayaClient, useSession } from './hooks'

function Probe({ client }: { client: ReturnType<typeof scriptedSetup>['client'] }) {
    const store = useSayaClient(client, '/w')
    const session = useSession(store)
    const { pending, broker } = useApprovals(client)
    return (
        <p>
            {session ? `session ${session.sessionId}` : 'no session'} / {pending.length} /{' '}
            {broker ? 'broker' : 'none'}
        </p>
    )
}

describe('hooks', () => {
    it('shares one store per client', () => {
        const { client } = scriptedSetup()
        expect(storeFor(client)).toBe(storeFor(client))
        storeFor(client).stop()
    })

    it('starts the store and follows the active session and the approvals', async () => {
        const { client } = scriptedSetup()
        render(<Probe client={client} />)
        expect(screen.getByText(/no session/)).toBeInTheDocument()
        await waitFor(() => expect(storeFor(client).getSnapshot().engine.state).toBe('ready'))
        expect(screen.getByText(/no session \/ 0 \/ broker/)).toBeInTheDocument()
        await act(async () => {
            void storeFor(client).send('update the summary')
            await new Promise(resolve => setTimeout(resolve, 20))
        })
        await waitFor(() => expect(screen.getByText(/ \/ 1 \/ broker/)).toBeInTheDocument())
        storeFor(client).stop()
    })
})
