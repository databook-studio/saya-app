import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { fakeKeys, v2Api } from '../../test/providers-fakes'
import { SetupGate } from './SetupGate'
import type { GatePhase } from './types'

describe('a first run whose saved key is refused', () => {
    it('goes Back to the key field of that provider, with the reason beside it', async () => {
        const api = v2Api({
            status: vi.fn(async () => ({
                configured: true,
                provider: 'groq',
                model: 'g-1',
                keySource: 'keyring' as const,
                keyName: 'groq',
                problems: [],
            })),
            probe: vi.fn(async () => ({ ok: false, message: 'probe failed: HTTP 401' })),
        })
        const client = { capabilities: { saya: { setup: {} } }, saya: { setup: api } } as never
        function Host() {
            const [phase, setPhase] = useState<GatePhase>('testing')
            return (
                <SetupGate
                    client={client}
                    keys={fakeKeys()}
                    phase={phase}
                    onPhase={setPhase}
                    onRestart={vi.fn()}
                >
                    <p>chat</p>
                </SetupGate>
            )
        }
        render(<Host />)
        expect(await screen.findByText('The key was not accepted.')).toBeInTheDocument()
        await userEvent.click(screen.getByRole('button', { name: 'Back' }))
        expect(await screen.findByRole('heading', { name: 'Connect Groq' })).toBeInTheDocument()
        expect(screen.getByText('The key was not accepted.')).toBeInTheDocument()
        expect(api.apply).not.toHaveBeenCalled()
    })
})
