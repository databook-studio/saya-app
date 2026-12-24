import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { onShipped } from './events'
import { ShipBar } from './ShipBar'
import type { ShipHost } from './types'

type Pushed = { pushed: boolean; branch: string; remote: string }

const fake = (over: Partial<ShipHost> = {}) =>
    ({
        push: vi.fn(async () => ({ pushed: true, branch: 'feature/x', remote: 'origin' })),
        createPr: vi.fn(async () => ({ created: true, url: 'https://github.com/o/r/pull/9' })),
        prStatus: vi.fn(async () => null),
        openPr: vi.fn(),
        ...over,
    }) satisfies ShipHost

const lastCommit = vi.fn(async () => ({ sha: 'abc1234', subject: 'Add the launch notes' }))
const show = (ship: ShipHost, withCommit = true) =>
    render(<ShipBar ship={ship} folder="/w" lastCommit={withCommit ? lastCommit : undefined} />)

const off: (() => void)[] = []
afterEach(() => off.splice(0).forEach(f => f()))

describe('ShipBar: push', () => {
    it('pushes the folder and says where the branch went', async () => {
        const ship = fake()
        show(ship)
        await userEvent.click(screen.getByRole('button', { name: 'Push branch' }))
        expect(ship.push).toHaveBeenCalledExactlyOnceWith('/w')
        expect(await screen.findByRole('status')).toHaveTextContent('Pushed feature/x to origin.')
    })

    it('says nothing was pushed when the user said no in the native question', async () => {
        const ship = fake({
            push: vi.fn(async () => ({ pushed: false, branch: 'main', remote: 'origin' })),
        })
        show(ship)
        await userEvent.click(screen.getByRole('button', { name: 'Push branch' }))
        expect(await screen.findByRole('status')).toHaveTextContent('Nothing was pushed.')
    })

    it("shows the host's own words when the push fails", async () => {
        const ship = fake({
            push: vi
                .fn()
                .mockRejectedValue({ kind: 'workspace', message: 'rejected: non-fast-forward' }),
        })
        show(ship)
        await userEvent.click(screen.getByRole('button', { name: 'Push branch' }))
        expect(await screen.findByRole('alert')).toHaveTextContent('rejected: non-fast-forward')
    })

    it('holds both buttons while one action runs, and tells the header to look again after a push', async () => {
        let finish: (v: { pushed: boolean; branch: string; remote: string }) => void = () =>
            undefined
        const ship = fake({ push: vi.fn(() => new Promise<Pushed>(r => (finish = r))) })
        const shipped = vi.fn()
        off.push(onShipped(shipped))
        show(ship)
        await userEvent.click(screen.getByRole('button', { name: 'Push branch' }))
        expect(screen.getByRole('button', { name: 'Push branch' })).toBeDisabled()
        expect(screen.getByRole('button', { name: 'Create PR' })).toBeDisabled()
        finish({ pushed: true, branch: 'b', remote: 'origin' })
        await waitFor(() =>
            expect(screen.getByRole('button', { name: 'Push branch' })).toBeEnabled()
        )
        expect(shipped).toHaveBeenCalledTimes(1)
    })
})

describe('ShipBar: pull request', () => {
    it('opens a dialog with the last commit as the title, and creates what was edited', async () => {
        const ship = fake()
        show(ship)
        await userEvent.click(screen.getByRole('button', { name: 'Create PR' }))
        const title = await screen.findByRole('textbox', { name: 'Title' })
        await waitFor(() => expect(title).toHaveValue('Add the launch notes'))
        await userEvent.clear(title)
        await userEvent.type(title, 'Launch notes')
        await userEvent.type(
            screen.getByRole('textbox', { name: 'Description' }),
            '--draft $(rm -rf /)'
        )
        await userEvent.click(screen.getByRole('button', { name: 'Create pull request' }))
        expect(ship.createPr).toHaveBeenCalledExactlyOnceWith(
            '/w',
            'Launch notes',
            '--draft $(rm -rf /)'
        )
        expect(await screen.findByRole('status')).toHaveTextContent('Pull request created.')
        expect(screen.queryByRole('dialog')).toBeNull()
    })

    it('opens the new pull request from the notice', async () => {
        const ship = fake()
        show(ship)
        await userEvent.click(screen.getByRole('button', { name: 'Create PR' }))
        await userEvent.click(await screen.findByRole('button', { name: 'Create pull request' }))
        await userEvent.click(await screen.findByRole('button', { name: 'Open it' }))
        expect(ship.openPr).toHaveBeenCalledWith('https://github.com/o/r/pull/9')
    })

    it('lets a blank title and description through, for the host to fill from the commits', async () => {
        const ship = fake()
        show(ship, false)
        await userEvent.click(screen.getByRole('button', { name: 'Create PR' }))
        expect(
            await screen.findByText(/left blank, they are filled from your commits/i)
        ).toBeInTheDocument()
        await userEvent.click(screen.getByRole('button', { name: 'Create pull request' }))
        expect(ship.createPr).toHaveBeenCalledWith('/w', '', '')
    })

    it('cancel closes the dialog and creates nothing', async () => {
        const ship = fake()
        show(ship)
        await userEvent.click(screen.getByRole('button', { name: 'Create PR' }))
        await userEvent.click(await screen.findByRole('button', { name: 'Cancel' }))
        expect(screen.queryByRole('dialog')).toBeNull()
        expect(ship.createPr).not.toHaveBeenCalled()
    })

    it('says so when the native question was declined', async () => {
        const ship = fake({ createPr: vi.fn(async () => ({ created: false, url: null })) })
        show(ship)
        await userEvent.click(screen.getByRole('button', { name: 'Create PR' }))
        await userEvent.click(await screen.findByRole('button', { name: 'Create pull request' }))
        expect(await screen.findByRole('status')).toHaveTextContent('No pull request was created.')
    })

    it('tells the user plainly when gh is missing or not logged in', async () => {
        const message =
            'The GitHub CLI (gh) is not installed. Install it from https://cli.github.com, then try again.'
        const ship = fake({ createPr: vi.fn().mockRejectedValue({ kind: 'not_found', message }) })
        show(ship)
        await userEvent.click(screen.getByRole('button', { name: 'Create PR' }))
        await userEvent.click(await screen.findByRole('button', { name: 'Create pull request' }))
        expect(await screen.findByRole('alert')).toHaveTextContent(
            'GitHub CLI (gh) is not installed'
        )
        expect(screen.queryByRole('dialog')).toBeNull()
    })
})
