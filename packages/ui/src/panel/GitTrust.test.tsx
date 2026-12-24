import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { GitChanges } from './GitChanges'
import type { GitHost } from './host-types'

const changes = [{ path: 'a.md', status: 'M', added: 1, removed: 0 }]

const host = (grant: () => Promise<boolean>) => {
    let trusted = false
    const git: GitHost = {
        status: vi.fn(() =>
            trusted
                ? Promise.resolve({ changes, truncated: false })
                : Promise.reject({ kind: 'denied', message: 'raw refusal' })
        ),
        diff: vi.fn(),
        trust: {
            blocked: vi.fn(async () => (trusted ? [] : ['filter.x.clean', 'core.sshcommand'])),
            grant: vi.fn(async () => (trusted = await grant())),
        },
    }
    return git
}

const ask = () => screen.findByRole('button', { name: "Trust this folder's Git settings" })

describe('a folder whose Git settings run programs', () => {
    it('says so, names them, and reads the folder once the user trusts them', async () => {
        const git = host(async () => true)
        render(<GitChanges git={git} folder="/w" refreshKey={0} />)
        const button = await ask()
        expect(screen.getByText(/Git settings run programs/)).toBeInTheDocument()
        expect(screen.getByText('filter.x.clean')).toBeInTheDocument()
        expect(screen.getByText('core.sshcommand')).toBeInTheDocument()
        expect(screen.queryByText('raw refusal')).toBeNull()
        await userEvent.click(button)
        expect(git.trust!.grant).toHaveBeenCalledWith('/w')
        expect(await screen.findByText('a.md')).toBeInTheDocument()
        expect(screen.queryByText(/Git settings run programs/)).toBeNull()
    })

    it('stays as it was when the user says no', async () => {
        const git = host(async () => false)
        render(<GitChanges git={git} folder="/w" refreshKey={0} />)
        await userEvent.click(await ask())
        expect(await ask()).toBeEnabled()
    })

    it('shows the plain error when nothing is blocked', async () => {
        const git = host(async () => true)
        git.trust!.blocked = vi.fn(async () => [])
        render(<GitChanges git={git} folder="/w" refreshKey={0} />)
        expect(await screen.findByText('raw refusal')).toBeInTheDocument()
        expect(screen.queryByRole('button', { name: /Trust/ })).toBeNull()
    })
})
