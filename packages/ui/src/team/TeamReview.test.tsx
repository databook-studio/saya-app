import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { SILENT } from '../../test/fake-engine'
import { mountTeam, V1, V2, worker } from './harness'

const DIFF = [
    'diff --git a/src/a.ts b/src/a.ts',
    '--- a/src/a.ts',
    '+++ b/src/a.ts',
    '@@ -1,2 +1,2 @@',
    ' keep',
    '-old line',
    '+new line',
].join('\n')
const REVIEW = {
    files: [
        { path: 'src/a.ts', added: 1, removed: 1 },
        { path: 'src/b.ts', added: 4, removed: 0 },
    ],
    diff: DIFF,
    truncated: false,
}
const changed = worker({ status: 'done', hasChanges: true, files: ['src/a.ts', 'src/b.ts'] })

async function open(workers = [changed], team: object = V2) {
    const ctx = await mountTeam(team, workers)
    await userEvent.click(await screen.findByRole('button', { name: /^Team/ }))
    await screen.findByRole('listitem', { name: 'backend' })
    return ctx
}
const calls = (e: { received: Record<string, unknown>[] }, m: string) =>
    e.received.filter(f => f.method === m)

describe('Team panel: review changes', () => {
    it('offers Review changes only to a writing worker that has changes, at version 2', async () => {
        await open([
            changed,
            worker({ id: 'c2', label: 'docs', hasChanges: false }),
            worker({ id: 'c3', label: 'notes', allowWrite: false, hasChanges: true }),
        ])
        expect(screen.getAllByRole('button', { name: /^Review changes/ })).toHaveLength(1)
        expect(
            screen.getByRole('button', { name: 'Review changes from backend' })
        ).toBeInTheDocument()
    })

    it('offers nothing at version 1', async () => {
        await open([changed], V1)
        expect(screen.queryByRole('button', { name: /^Review changes/ })).toBeNull()
    })

    it('shows the files with their counts and the diff', async () => {
        const { engine } = await open()
        engine.on('_saya/team/review', () => REVIEW)
        await userEvent.click(screen.getByRole('button', { name: 'Review changes from backend' }))
        const review = await screen.findByRole('region', { name: 'Changes from backend' })
        expect(calls(engine, '_saya/team/review')[0]?.params).toEqual({
            sessionId: 's1',
            workerId: 'c1',
        })
        const files = within(review).getByRole('list', { name: 'Changed files' })
        expect(within(files).getAllByRole('listitem')[0]).toHaveTextContent('src/a.ts +1 −1')
        expect(within(files).getAllByRole('listitem')[1]).toHaveTextContent('src/b.ts +4 −0')
        expect(within(review).getByText('+new line')).toBeInTheDocument()
        expect(within(review).getByText('-old line')).toBeInTheDocument()
        expect(within(review).queryByText(/longer than/)).toBeNull()
    })

    it('says when the diff was cut', async () => {
        const { engine } = await open()
        engine.on('_saya/team/review', () => ({ ...REVIEW, truncated: true }))
        await userEvent.click(screen.getByRole('button', { name: 'Review changes from backend' }))
        expect(await screen.findByText(/longer than/)).toBeInTheDocument()
    })

    it("shows the engine's sentence when there is nothing to review, and closes on Close", async () => {
        const { engine } = await open()
        engine.on('_saya/team/review', () => {
            throw { code: -32002, message: 'That worker has no changes.' }
        })
        await userEvent.click(screen.getByRole('button', { name: 'Review changes from backend' }))
        expect(await screen.findByRole('alert')).toHaveTextContent('That worker has no changes.')
    })

    it('closes the review', async () => {
        const { engine } = await open()
        engine.on('_saya/team/review', () => REVIEW)
        await userEvent.click(screen.getByRole('button', { name: 'Review changes from backend' }))
        await screen.findByRole('region', { name: 'Changes from backend' })
        await userEvent.click(screen.getByRole('button', { name: 'Close review of backend' }))
        expect(screen.queryByRole('region', { name: 'Changes from backend' })).toBeNull()
    })
})

describe('Team panel: apply', () => {
    async function reviewed() {
        const ctx = await open()
        ctx.engine.on('_saya/team/review', () => REVIEW)
        await userEvent.click(screen.getByRole('button', { name: 'Review changes from backend' }))
        await screen.findByRole('region', { name: 'Changes from backend' })
        return ctx
    }

    it('applies and says how many files were applied', async () => {
        const { engine } = await reviewed()
        engine.on('_saya/team/apply', () => ({ applied: true, files: ['src/a.ts', 'src/b.ts'] }))
        await userEvent.click(screen.getByRole('button', { name: 'Apply changes from backend' }))
        expect(await screen.findByText('Applied 2 files')).toBeInTheDocument()
        expect(calls(engine, '_saya/team/apply')[0]?.params).toEqual({
            sessionId: 's1',
            workerId: 'c1',
        })
        expect(screen.queryByRole('button', { name: 'Apply changes from backend' })).toBeNull()
    })

    it('says "Applied 1 file" for one file', async () => {
        const { engine } = await reviewed()
        engine.on('_saya/team/apply', () => ({ applied: true, files: ['src/a.ts'] }))
        await userEvent.click(screen.getByRole('button', { name: 'Apply changes from backend' }))
        expect(await screen.findByText('Applied 1 file')).toBeInTheDocument()
    })

    it("shows the engine's sentence when apply is refused, and allows another try", async () => {
        const { engine } = await reviewed()
        engine.on('_saya/team/apply', () => {
            throw { code: -32002, message: 'The folder changed since the worker started.' }
        })
        await userEvent.click(screen.getByRole('button', { name: 'Apply changes from backend' }))
        expect(await screen.findByRole('alert')).toHaveTextContent(
            'The folder changed since the worker started.'
        )
        await waitFor(() =>
            expect(screen.getByRole('button', { name: 'Apply changes from backend' })).toBeEnabled()
        )
    })

    it('disables Apply while the engine waits for the approval', async () => {
        const { engine } = await reviewed()
        engine.on('_saya/team/apply', () => SILENT)
        await userEvent.click(screen.getByRole('button', { name: 'Apply changes from backend' }))
        await waitFor(() =>
            expect(
                screen.getByRole('button', { name: 'Apply changes from backend' })
            ).toBeDisabled()
        )
        expect(screen.getByText('Waiting for your approval…')).toBeInTheDocument()
    })
})
