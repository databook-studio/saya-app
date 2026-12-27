import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { McpServerRow, McpSignInResult, McpSignInState } from '@saya/acp-client'
import { McpPage } from './McpPage'
import type { McpConfig } from './types'

const ADDRESS = 'https://login.example.com/authorize?state=s'

const team = (signInState: McpSignInState | undefined, layer = 'user'): McpServerRow => ({
    name: 'team',
    kind: 'web',
    url: 'https://mcp.example.com/mcp',
    reach: 'internet',
    encrypted: true,
    signIn: true,
    headers: [],
    warnings: [],
    digest: 'd1',
    layer,
    editable: layer === 'user',
    used: true,
    ...(signInState ? { signInState } : {}),
})

/** An engine where a sign-in ends when the test says how. */
function engine(first: McpServerRow, offered = true, quick = true) {
    let row = first
    let end: ((r: McpSignInResult) => void) | undefined
    let refuse: ((e: unknown) => void) | undefined
    let lookedUp: (() => void) | undefined
    const signIn = {
        seconds: 300,
        start: vi.fn(
            (_: { name: string; digest: string }, onLookedUp?: () => void) =>
                new Promise<McpSignInResult>((yes, no) => {
                    lookedUp = onLookedUp
                    if (quick) onLookedUp?.()
                    end = yes
                    refuse = no
                })
        ),
        cancel: vi.fn(async () => {
            end?.({ ok: false, reason: 'cancelled', error: 'the sign-in was cancelled' })
            return true
        }),
        address: vi.fn(async () => ADDRESS),
        out: vi.fn(async () => {
            row = team('needed')
            return true
        }),
    }
    const api = {
        key: {},
        keys: { store: vi.fn(), remove: vi.fn() },
        list: vi.fn(async () => ({ servers: [row], truncated: false })),
        test: vi.fn(async () => ({
            ok: false,
            error: 'not signed in: run `saya mcp login team`',
            needs: 'sign-in',
            tools: [],
            dropped: [],
        })),
        plan: vi.fn(),
        apply: vi.fn(),
        ...(offered ? { signIn } : {}),
    } as unknown as McpConfig
    return {
        api,
        signIn,
        finish: (result: McpSignInResult) => {
            if (result.ok) row = team('signed-in')
            end?.(result)
        },
        lookedUp: () => lookedUp?.(),
        refuse: (why: unknown) => refuse?.(why),
    }
}

async function open(first: McpServerRow, offered = true, quick = true) {
    const ctx = engine(first, offered, quick)
    const view = render(<McpPage api={ctx.api} cwd="/w" />)
    await screen.findByRole('listitem', { name: 'team' })
    return { ...ctx, ...view, user: userEvent.setup() }
}

const button = (name: string) => screen.getByRole('button', { name })
const none = (name: string) => expect(screen.queryByRole('button', { name })).toBeNull()

describe('signing in to a server', () => {
    it('goes from needed, through waiting, to signed in and out again, by keyboard', async () => {
        const { user, signIn, finish } = await open(team('needed'))
        expect(screen.getByText('Needs sign-in')).toBeInTheDocument()
        button('Sign in to team').focus()
        await user.keyboard('{Enter}')
        expect(signIn.start).toHaveBeenCalledExactlyOnceWith(
            { name: 'team', digest: 'd1' },
            expect.any(Function)
        )
        expect(screen.getByText(/Finish signing in in your browser/)).toBeInTheDocument()
        expect(screen.getByText(/after 5 minutes/)).toBeInTheDocument()
        none('Sign in to team')
        // The button pressed is gone: the keyboard stays where it was.
        await waitFor(() => expect(button('Cancel signing in to team')).toHaveFocus())
        finish({ ok: true })
        expect(await screen.findByText('Signed in')).toBeInTheDocument()
        expect(screen.getByText(/New chats can use it/)).toHaveTextContent(/reopen/i)
        await waitFor(() => expect(button('Sign out of team')).toHaveFocus())
        await user.keyboard('{Enter}')
        expect(await screen.findByText('Needs sign-in')).toBeInTheDocument()
        expect(signIn.out).toHaveBeenCalledExactlyOnceWith('team')
        expect(screen.getByText(/Signed out/)).toHaveTextContent(/until they are closed/)
    })

    it('is announced: the waiting line is a status and a failure an alert', async () => {
        const { user, finish } = await open(team('needed'))
        await user.click(button('Sign in to team'))
        const said = screen.getByText(/Finish signing in in your browser/)
        expect(said.closest('[role="status"]')).not.toBeNull()
        const why = 'sign-in to "team" failed: <b>no</b>'
        finish({ ok: false, reason: 'failed', error: why })
        const alert = await screen.findByRole('alert')
        expect(within(alert).getByText('SAYA could not sign in')).toBeInTheDocument()
        expect(within(alert).getByText(why)).toBeInTheDocument()
        expect(button('Sign in to team')).toBeEnabled()
    })

    it('says that it asks the server first, and can be cancelled then too', async () => {
        const { user, signIn, lookedUp } = await open(team('needed'), true, false)
        await user.click(button('Sign in to team'))
        const said = screen.getByText('Asking the server where to sign in.')
        expect(said.closest('[role="status"]')).not.toBeNull()
        expect(screen.queryByText(/in your browser/)).toBeNull()
        none('Browser did not open?')
        expect(button('Cancel signing in to team')).toHaveFocus()
        act(lookedUp)
        expect(screen.getByText(/Finish signing in in your browser/)).toBeInTheDocument()
        expect(button('Cancel signing in to team')).toHaveFocus()
        await user.click(button('Cancel signing in to team'))
        expect(signIn.cancel).toHaveBeenCalledExactlyOnceWith('team')
    })

    it('can be cancelled, which is no error', async () => {
        const { user, signIn } = await open(team('needed'))
        await user.click(button('Sign in to team'))
        await user.click(button('Cancel signing in to team'))
        expect(signIn.cancel).toHaveBeenCalledExactlyOnceWith('team')
        expect(await screen.findByText(/You cancelled/)).toBeInTheDocument()
        expect(screen.queryByRole('alert')).toBeNull()
        expect(button('Sign in to team')).toHaveFocus()
    })

    it('says plainly that time ran out, and when the person did not allow it', async () => {
        const { user, finish, refuse } = await open(team('needed'))
        await user.click(button('Sign in to team'))
        finish({ ok: false, reason: 'timed-out', error: 'the sign-in took too long' })
        expect(await screen.findByText(/took too long/)).toBeInTheDocument()
        await user.click(button('Sign in to team'))
        refuse({ message: 'You did not allow it, so SAYA did not sign in.' })
        expect(await screen.findByText(/You did not allow it/)).toBeInTheDocument()
    })

    it('shows the address only when asked, and not after the sign-in', async () => {
        const { user, signIn, finish } = await open(team('needed'))
        await user.click(button('Sign in to team'))
        expect(signIn.address).not.toHaveBeenCalled()
        await user.click(button('Browser did not open?'))
        const box = await screen.findByLabelText('Address to open in your browser')
        expect(box).toHaveValue(ADDRESS)
        expect(box).toHaveAttribute('readonly')
        finish({ ok: true })
        await screen.findByText('Signed in')
        expect(document.body.innerHTML).not.toContain('state=s')
    })

    it('says when signing out failed, and stays signed in', async () => {
        const { user, signIn } = await open(team('signed-in'))
        signIn.out.mockRejectedValueOnce({ message: 'the OS key store failed' })
        await user.click(button('Sign out of team'))
        const alert = await screen.findByRole('alert')
        expect(alert).toHaveTextContent('SAYA could not sign out')
        expect(alert).toHaveTextContent('the OS key store failed')
        expect(screen.getByText('Signed in')).toBeInTheDocument()
    })

    it('goes on while the page is closed, and is there when it opens again', async () => {
        const { user, api, finish, unmount } = await open(team('needed'))
        await user.click(button('Sign in to team'))
        unmount()
        render(<McpPage api={api} cwd="/w" />)
        expect(await screen.findByText(/Finish signing in in your browser/)).toBeInTheDocument()
        finish({ ok: true })
        expect(await screen.findByText('Signed in')).toBeInTheDocument()
    })

    it('is not there for a server without sign-in, a folder’s own, or an older engine', async () => {
        for (const row of [team('not-used'), team(undefined), team('needed', 'project')]) {
            const { unmount } = await open(row)
            none('Sign in to team')
            expect(screen.queryByText('Needs sign-in')).toBeNull()
            unmount()
        }
        await open(team('needed'), false)
        none('Sign in to team')
    })

    it('says so when the key store cannot be read', async () => {
        await open(team('unknown'))
        expect(screen.getByText(/could not check whether you are signed in/)).toBeInTheDocument()
        expect(button('Sign in to team')).toBeInTheDocument()
    })

    it('takes a test before the sign-in as too early, not as a failure', async () => {
        const { user, finish } = await open(team('needed'))
        await user.click(button('Test'))
        expect(await screen.findByText('Sign in first')).toBeInTheDocument()
        expect(screen.queryByRole('alert')).toBeNull()
        expect(document.body).not.toHaveTextContent('saya mcp login')
        // Signed in, that answer is old.
        await user.click(button('Sign in to team'))
        finish({ ok: true })
        await waitFor(() => expect(screen.queryByText('Sign in first')).toBeNull())
    })
})
