import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { BranchMenu } from '../composer/BranchMenu'
import type { ShipHost } from '../ship'
import { ChangesPane } from './ChangesPane'
import type { GitHost, GitWriteHost } from './host-types'

const SAID = 'git is not installed. Install it from https://git-scm.com, then restart SAYA.'

/** A host on a computer without git: every call that needs it refuses with the host's words. */
const refuse = () => Promise.reject({ kind: 'not_found', message: SAID })
const write = new Proxy({} as GitWriteHost, {
    get: (_, name) => (name === 'branch' ? () => Promise.resolve(null) : vi.fn(refuse)),
})
const git: GitHost = { status: refuse, diff: refuse, write }
const ship: ShipHost = { push: refuse, createPr: refuse, prStatus: refuse, openPr: vi.fn() }

describe('without git', () => {
    it('says so in the Changes pane and offers nothing that would need it', async () => {
        render(
            <ChangesPane files={[]} git={{ host: git, folder: '/w', refreshKey: 0 }} ship={ship} />
        )
        expect(await screen.findByText(SAID)).toBeInTheDocument()
        for (const name of [/New branch/, /Commit/, /Push/, /Create PR/, /Stage/])
            expect(screen.queryByRole('button', { name })).not.toBeInTheDocument()
        expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    })

    it('shows no branch chip', async () => {
        render(<BranchMenu write={write} cwd="/w" running={false} onNotice={vi.fn()} />)
        await Promise.resolve()
        expect(screen.queryByRole('button')).not.toBeInTheDocument()
    })
})
