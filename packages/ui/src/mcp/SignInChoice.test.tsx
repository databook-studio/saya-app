import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { McpEntry, McpServerRow, McpTestResult } from '@saya/acp-client'
import { McpPage } from './McpPage'
import type { McpConfig } from './types'

const URL = 'https://mcp.example.com/mcp'

const statement = (name: string, signIn: boolean) => ({
    name,
    kind: 'web' as const,
    url: URL,
    reach: 'internet',
    encrypted: true,
    signIn,
    headers: [],
    warnings: [],
    digest: `${name}-${signIn}`,
})

/** An engine that saves what is planned; `test` answers with `result`. */
function engine(result: McpTestResult, saved: McpServerRow[] = []) {
    let servers = saved
    let entry: McpEntry | undefined
    const api = {
        key: {},
        keys: { store: vi.fn(async () => {}), remove: vi.fn(async () => {}) },
        list: vi.fn(async () => ({ servers, truncated: false })),
        test: vi.fn(async () => result),
        plan: vi.fn(async (entries: McpEntry[]) => {
            entry = entries[0]
            const on = !!entry && 'signIn' in entry && entry.signIn === true
            const mcp = entry && 'url' in entry ? [statement(entry.name, on)] : []
            return { planId: 'p', file: 'c', created: false, changes: [], mcp }
        }),
        apply: vi.fn(async () => {
            const gone = servers.some(s => s.name === entry?.name)
            servers = servers.filter(s => s.name !== entry?.name)
            if (!entry || !('url' in entry)) return gone ? { signInsForgotten: ['team'] } : {}
            const on = entry.signIn === true
            servers = [...servers, row(entry.name, on)]
            return {}
        }),
        signIn: {
            seconds: 300,
            start: vi.fn(async () => ({ ok: true as const })),
            cancel: vi.fn(async () => true),
            address: vi.fn(async () => URL),
            out: vi.fn(async () => true),
        },
    }
    return api satisfies McpConfig
}

const row = (name: string, signIn: boolean): McpServerRow => ({
    ...statement(name, signIn),
    layer: 'user',
    editable: true,
    used: true,
    signInState: signIn ? 'needed' : 'not-used',
})

const WANTS: McpTestResult = {
    ok: false,
    error: 'the server wants you to sign in (HTTP 401)',
    needs: 'sign-in',
    tools: [],
    dropped: [],
}

async function open(result = WANTS, saved: McpServerRow[] = []) {
    const api = engine(result, saved)
    render(<McpPage api={api} cwd="/w" />)
    await screen.findByRole('button', { name: 'Add a server' })
    return { api, user: userEvent.setup() }
}

async function addWeb(user: ReturnType<typeof userEvent.setup>) {
    await user.click(screen.getByRole('button', { name: 'Add a server' }))
    await user.type(screen.getByLabelText('Name'), 'team')
    await user.click(screen.getByLabelText('A web address'))
    await user.type(screen.getByLabelText('Web address'), URL)
}
const press = (user: ReturnType<typeof userEvent.setup>, name: string) =>
    user.click(screen.getByRole('button', { name }))

describe('choosing how a web server lets you in', () => {
    it('adds a server to sign in to, says so before saving, and leads to signing in', async () => {
        const { api, user } = await open()
        await addWeb(user)
        const choice = within(screen.getByRole('group', { name: 'How you get in' }))
        expect(choice.getByLabelText('No sign-in or key')).toBeChecked()
        expect(screen.queryByRole('button', { name: 'Add a header' })).toBeNull()
        await user.click(choice.getByLabelText('Sign in with the browser'))
        await press(user, 'Continue')
        await screen.findByRole('heading', { name: 'Check team' })
        expect(api.plan).toHaveBeenLastCalledWith([{ name: 'team', url: URL, signIn: true }])
        expect(screen.getByText(/With your browser/)).toBeInTheDocument()
        // Tried too early: that is no failure.
        await press(user, 'Test')
        expect(await screen.findByText('Sign in first')).toBeInTheDocument()
        expect(screen.queryByRole('alert')).toBeNull()
        await press(user, 'Save')
        expect(await screen.findByText(/team is saved. Sign in to use it/)).toBeInTheDocument()
        await waitFor(() =>
            expect(screen.getByRole('button', { name: 'Sign in to team' })).toHaveFocus()
        )
        expect(api.signIn.start).not.toHaveBeenCalled()
    })

    it('asks for a key where one is chosen, and forgets the empty row when it is not', async () => {
        const { api, user } = await open()
        await addWeb(user)
        await user.click(screen.getByLabelText('A key'))
        expect(screen.getByLabelText('Name of header 1')).toHaveValue('Authorization')
        await press(user, 'Continue')
        expect(await screen.findByText(/Give a value for Authorization/)).toBeInTheDocument()
        await user.click(screen.getByLabelText('Sign in with the browser'))
        expect(screen.queryByLabelText('Name of header 1')).toBeNull()
        await press(user, 'Continue')
        await screen.findByRole('heading', { name: 'Check team' })
        expect(api.plan).toHaveBeenLastCalledWith([{ name: 'team', url: URL, signIn: true }])
    })

    it('offers it when the test finds out, and shows the review again without saving', async () => {
        const { api, user } = await open()
        await addWeb(user)
        await press(user, 'Continue')
        await screen.findByRole('heading', { name: 'Check team' })
        expect(screen.queryByText(/With your browser/)).toBeNull()
        await press(user, 'Test')
        expect(await screen.findByText('This server wants you to sign in')).toBeInTheDocument()
        await press(user, 'Set it to sign in')
        expect(await screen.findByText(/With your browser/)).toBeInTheDocument()
        expect(screen.queryByText('This server wants you to sign in')).toBeNull()
        expect(api.plan).toHaveBeenLastCalledWith([{ name: 'team', url: URL, signIn: true }])
        expect(api.apply).not.toHaveBeenCalled()
    })

    it('offers it for a saved server too, through the same review', async () => {
        const { api, user } = await open(WANTS, [row('team', false)])
        await press(user, 'Test')
        await user.click(await screen.findByRole('button', { name: 'Set it to sign in' }))
        await screen.findByRole('heading', { name: 'Check team' })
        expect(screen.queryByText(/already saved under this name/)).toBeNull()
        expect(api.apply).not.toHaveBeenCalled()
    })

    it('says a key is probably missing when that is what the server wants', async () => {
        const { user } = await open({ ...WANTS, needs: 'key', error: 'refused (HTTP 401)' }, [
            row('team', false),
        ])
        await press(user, 'Test')
        expect(await screen.findByRole('alert')).toHaveTextContent(/key is probably missing/)
        expect(screen.queryByRole('button', { name: 'Set it to sign in' })).toBeNull()
    })

    it('says what to do when the provider registers no apps by itself', async () => {
        const { api, user } = await open(WANTS, [row('team', true)])
        api.signIn.start.mockResolvedValueOnce({
            ok: false,
            reason: 'failed',
            error: 'no client id',
            needs: 'client-id',
        } as never)
        await press(user, 'Sign in to team')
        const alert = await screen.findByRole('alert')
        expect(alert).toHaveTextContent(/client ID/)
        expect(alert).toHaveTextContent('oauth_client_id')
        expect(alert).toHaveTextContent('[mcp_servers.team]')
    })

    it('says that a removed server’s sign-in went with it', async () => {
        const { user } = await open(WANTS, [row('team', true)])
        await press(user, 'Remove')
        const ask = screen.getByRole('alertdialog')
        expect(ask).toHaveTextContent(/sign-in is forgotten/)
        await user.click(within(ask).getByRole('button', { name: 'Remove' }))
        expect(await screen.findByText(/team is removed, and its sign-in/)).toBeInTheDocument()
    })
})
