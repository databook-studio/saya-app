import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { fakeSetup } from '../../test/fake-engine'
import { ChatShell } from './ChatShell'
import type { ChatHost } from './types'

const marked = [
    { name: 'commit', description: 'c', _meta: { saya: { needs: 'git' } } },
    { name: 'init', description: 'i', _meta: { saya: { needs: 'folder' } } },
]

async function suggested(status: () => Promise<{ changes: never[]; truncated: boolean }>) {
    const setup = fakeSetup()
    setup.engine.on('session/prompt', () => ({ stopReason: 'end_turn' }))
    const host = { openExternal: vi.fn(), git: { status, diff: vi.fn() } } as unknown as ChatHost
    render(<ChatShell client={setup.client} workspace="/work" host={host} />)
    const box = () => screen.getByRole('textbox', { name: 'Message' })
    await waitFor(() => expect(box()).toBeEnabled())
    await userEvent.type(box(), 'hello{Enter}')
    await waitFor(() => expect(setup.engine.count('session/prompt')).toBe(1))
    await act(async () => {
        setup.engine.update('s1', {
            sessionUpdate: 'available_commands_update',
            availableCommands: marked,
        })
    })
    await userEvent.type(box(), '/')
    return () => screen.queryAllByRole('option').map(o => o.textContent)
}

describe('commands that need a Git folder', () => {
    it('are not offered where there is no repository', async () => {
        const offered = await suggested(async () => {
            throw 'not a git repository'
        })
        await waitFor(() => expect(offered().join()).toContain('/init'))
        await waitFor(() => expect(offered().join()).not.toContain('/commit'))
    })

    it('are offered in a repository, and when Git cannot be asked for another reason', async () => {
        const offered = await suggested(async () => {
            throw 'git is turned off for this folder'
        })
        await waitFor(() => expect(offered().join()).toContain('/commit'))
    })
})
