import { act, fireEvent, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SILENT } from '../../test/fake-engine'
import { mountTeam, V2, worker } from './harness'

const REVIEW = {
    files: [{ path: 'src/a.ts', added: 1, removed: 1 }],
    diff: '@@ -1 +1 @@\n-a\n+b',
    truncated: false,
}

afterEach(() => void vi.useRealTimers())

describe('Team panel: an apply that waits for the person', () => {
    it('applies when the approval is answered after 45 s, and shows the count', async () => {
        const changed = worker({ status: 'done', hasChanges: true, files: ['src/a.ts'] })
        const { engine, store } = await mountTeam(V2, [changed])
        await userEvent.click(await screen.findByRole('button', { name: /^Team/ }))
        engine.on('_saya/team/review', () => REVIEW)
        engine.on('_saya/team/apply', () => SILENT)
        await userEvent.click(
            await screen.findByRole('button', { name: 'Review changes from backend' })
        )
        const apply = await screen.findByRole('button', { name: 'Apply changes from backend' })
        await vi.waitFor(() => expect(apply).toBeEnabled())

        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
        fireEvent.click(apply)
        await act(() => vi.advanceTimersByTimeAsync(45_000))
        expect(screen.getByText('Waiting for your approval…')).toBeInTheDocument()
        expect(screen.queryByRole('alert')).toBeNull()
        const id = engine.received.find(f => f.method === '_saya/team/apply')?.id
        engine.send({ id, result: { applied: true, files: ['src/a.ts', 'src/b.ts'] } })
        vi.useRealTimers()

        expect(await screen.findByText('Applied 2 files')).toBeInTheDocument()
        expect(screen.queryByRole('alert')).toBeNull()
        expect(store.getSnapshot().children['c1']?.hasChanges).toBe(false)
    })
})
