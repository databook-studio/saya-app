import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { McpEntry, McpServerRow, McpStatement, SetupPlan } from '@saya/acp-client'
import { McpPage } from './McpPage'
import type { McpConfig } from './types'

const SAVED: McpServerRow = {
    name: 'docs',
    kind: 'program',
    command: '/usr/local/bin/docs',
    args: ['--stdio'],
    folder: '/h',
    foundAt: '/usr/local/bin/docs',
    alsoPassed: ['PATH'],
    env: [{ name: 'T', from: 'keyring', key: 'mcp.docs.t', ownKey: true, resolves: false }],
    warnings: [],
    digest: 'd1',
    layer: 'user',
    editable: true,
    used: true,
}
const PROJECT: McpServerRow = {
    ...SAVED,
    name: 'theirs',
    env: [],
    digest: 'd2',
    layer: 'project',
    editable: false,
    used: false,
}

function statement(entry: McpEntry): McpStatement[] {
    if (!('command' in entry)) return []
    return [
        {
            name: entry.name,
            kind: 'program',
            command: entry.command,
            args: entry.args ?? [],
            folder: '/h',
            alsoPassed: ['PATH'],
            env: Object.entries(entry.env ?? {}).map(([name, ref]) => {
                const key = 'env' in ref ? ref.env : ref.keyring
                const own = !('env' in ref) && key.startsWith(`mcp.${entry.name}.`)
                return { name, from: 'env' in ref ? 'env' : 'keyring', key, ownKey: own }
            }),
            warnings: [{ field: 'args', reason: 'hidden-characters' }],
            digest: 'new',
        },
    ]
}

function fake(servers: McpServerRow[] = []) {
    const calls: unknown[] = []
    const api = {
        key: {},
        keys: {
            store: vi.fn(async (name: string) => void calls.push(['store', name])),
            remove: vi.fn(async (name: string) => void calls.push(['remove', name])),
        },
        list: vi.fn(async () => ({ servers, truncated: false })),
        test: vi.fn(async () => ({
            ok: true,
            tools: [{ name: 'read', description: '<img src=x>' }],
            dropped: [],
        })),
        plan: vi.fn(async (entries: McpEntry[]): Promise<SetupPlan> => {
            calls.push(['plan', entries])
            const first = entries[0]!
            return {
                planId: 'plan-1',
                file: 'c',
                created: false,
                changes: [],
                mcp: statement(first),
                keysNoLongerUsed:
                    'remove' in first || JSON.stringify(first).includes('mcp.docs.t.2')
                        ? ['mcp.docs.t']
                        : [],
            }
        }),
        apply: vi.fn(async (planId: string) => {
            calls.push(['apply', planId])
            return {}
        }),
        pickProgram: vi.fn(async () => '/opt/tools/npx'),
    } satisfies McpConfig
    return { api, calls }
}

async function open(servers?: McpServerRow[]) {
    const ctx = fake(servers)
    const view = render(<McpPage api={ctx.api} cwd="/work" />)
    await screen.findByRole('button', { name: 'Add a server' })
    return { ...ctx, ...view, user: userEvent.setup() }
}

const type = async (user: ReturnType<typeof userEvent.setup>, label: string, text: string) =>
    user.type(screen.getByLabelText(label), text)

describe('McpPage list', () => {
    it('says what each server is, where its keys are, and why one cannot be changed', async () => {
        const { api } = await open([SAVED, PROJECT])
        expect(api.list).toHaveBeenCalledWith('/work')
        const docs = within(screen.getByRole('listitem', { name: 'docs' }))
        expect(docs.getByText('/usr/local/bin/docs --stdio')).toBeInTheDocument()
        expect(docs.getByText(/T: mcp\.docs\.t in .*\(not found\)/)).toBeInTheDocument()
        expect(docs.getByText('Not tested since SAYA started.')).toBeInTheDocument()
        const theirs = within(screen.getByRole('listitem', { name: 'theirs' }))
        expect(theirs.getByText(/folder’s own settings file/)).toBeInTheDocument()
        expect(theirs.queryByRole('button')).not.toBeInTheDocument()
    })

    it('tests a saved server and shows what it wrote as text', async () => {
        const { api, user } = await open([SAVED])
        await user.click(screen.getByRole('button', { name: 'Test' }))
        expect(api.test).toHaveBeenCalledWith(
            { name: 'docs', digest: 'd1' },
            expect.any(AbortSignal)
        )
        expect(await screen.findByText('<img src=x>')).toBeInTheDocument()
        expect(document.querySelector('img')).toBeNull()
    })

    it('removes after asking, then asks separately about its keys', async () => {
        const { api, user } = await open([SAVED])
        await user.click(screen.getByRole('button', { name: 'Remove' }))
        expect(api.plan).not.toHaveBeenCalled()
        await user.click(
            within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Remove' })
        )
        await waitFor(() => expect(api.apply).toHaveBeenCalledWith('plan-1'))
        expect(api.plan).toHaveBeenCalledWith([{ name: 'docs', remove: true }])
        const keys = await screen.findByRole('alertdialog', { name: 'Delete its stored keys too?' })
        expect(api.keys.remove).not.toHaveBeenCalled()
        await user.click(within(keys).getByRole('button', { name: 'Delete' }))
        expect(api.keys.remove).toHaveBeenCalledWith('mcp.docs.t')
    })
})

describe('McpPage changing', () => {
    it('keeps the old key until the change is saved', async () => {
        const { api, user, unmount } = await open([SAVED])
        await user.click(screen.getByRole('button', { name: 'Change' }))
        await user.selectOptions(screen.getByLabelText('Where T comes from'), 'new')
        await user.type(screen.getByLabelText('Value of T'), 'replacement')
        await user.click(screen.getByRole('button', { name: 'Continue' }))
        await screen.findByRole('heading', { name: 'Check docs' })
        expect(api.keys.store).toHaveBeenCalledWith('mcp.docs.t.2', 'replacement')
        unmount()
        expect(api.keys.remove).toHaveBeenCalledExactlyOnceWith('mcp.docs.t.2')
    })

    it('offers to delete the replaced key once the change is saved', async () => {
        const { api, user } = await open([SAVED])
        await user.click(screen.getByRole('button', { name: 'Change' }))
        await user.selectOptions(screen.getByLabelText('Where T comes from'), 'new')
        await user.type(screen.getByLabelText('Value of T'), 'replacement')
        await user.click(screen.getByRole('button', { name: 'Continue' }))
        await user.click(await screen.findByRole('button', { name: 'Save' }))
        const ask = await screen.findByRole('alertdialog', { name: 'Delete its stored keys too?' })
        expect(api.keys.remove).not.toHaveBeenCalled()
        await user.click(within(ask).getByRole('button', { name: 'Delete' }))
        expect(api.keys.remove).toHaveBeenCalledExactlyOnceWith('mcp.docs.t')
    })
})

describe('McpPage adding', () => {
    async function fill(user: ReturnType<typeof userEvent.setup>) {
        await user.click(screen.getByRole('button', { name: 'Add a server' }))
        await type(user, 'Name', 'files')
        await type(user, 'Program', 'npx')
        await user.click(screen.getByRole('button', { name: 'Add an argument' }))
        await type(user, 'Argument 1', '-y')
        await user.click(screen.getByRole('button', { name: 'Add a variable' }))
        await type(user, 'Name of variable 1', 'TOKEN')
        await type(user, 'Value of TOKEN', 'sk-very-secret')
    }

    it('stores the key, plans by name only, shows what would run, and saves on Save', async () => {
        const { api, calls, user } = await open()
        await fill(user)
        await user.click(screen.getByRole('button', { name: 'Continue' }))
        await screen.findByRole('heading', { name: 'Check files' })
        // The engine judges the entry before anything is stored, and again with the key there.
        expect(calls.map(c => (c as unknown[])[0])).toEqual(['plan', 'store', 'plan'])
        expect(calls[1]).toEqual(['store', 'mcp.files.token'])
        expect(JSON.stringify(api.plan.mock.calls)).not.toContain('secret')
        expect(document.body.innerHTML).not.toContain('secret')
        expect(
            screen.getByText('This program runs on this computer with your rights.')
        ).toBeInTheDocument()
        expect(screen.getByText(/has characters that cannot be seen/)).toBeInTheDocument()
        expect(screen.getByText('Used as written')).toBeInTheDocument()
        expect(api.apply).not.toHaveBeenCalled()
        expect(screen.getByText('Nothing has been started or saved yet.')).toBeVisible()
        await user.click(screen.getByRole('button', { name: 'Test' }))
        expect(api.test).toHaveBeenCalledWith(
            { planId: 'plan-1', name: 'files' },
            expect.any(AbortSignal)
        )
        await screen.findByText('It works: 1 tool')
        expect(screen.getByText(/used once for the test. It is not saved yet/)).toBeVisible()
        await user.click(screen.getByRole('button', { name: 'Save' }))
        expect(
            await screen.findByText(/files is saved\. It starts in new chats/)
        ).toBeInTheDocument()
        expect(api.apply).toHaveBeenCalledWith('plan-1')
        expect(api.keys.remove).not.toHaveBeenCalled()
    })

    it('takes back a key stored for a server that is not saved', async () => {
        const { api, user, unmount } = await open()
        await fill(user)
        await user.click(screen.getByRole('button', { name: 'Continue' }))
        await screen.findByRole('heading', { name: 'Check files' })
        unmount()
        expect(api.keys.remove).toHaveBeenCalledWith('mcp.files.token')
    })

    it('asks before a server is given a key the statement calls not its own', async () => {
        const { api, user } = await open()
        await user.click(screen.getByRole('button', { name: 'Add a server' }))
        await type(user, 'Name', 'files')
        await type(user, 'Program', 'npx')
        await user.click(screen.getByRole('button', { name: 'Add a variable' }))
        await type(user, 'Name of variable 1', 'TOKEN')
        await user.selectOptions(screen.getByLabelText('Where TOKEN comes from'), 'env')
        await type(user, 'Environment variable for TOKEN', 'OPENAI_API_KEY')
        await user.click(screen.getByRole('button', { name: 'Continue' }))
        const ask = await screen.findByRole('alertdialog')
        expect(ask).toHaveTextContent('the environment variable OPENAI_API_KEY')
        await user.click(within(ask).getByRole('button', { name: 'Cancel' }))
        expect(screen.queryByRole('heading', { name: 'Check files' })).not.toBeInTheDocument()
        expect(api.test).not.toHaveBeenCalled()
        expect(api.apply).not.toHaveBeenCalled()
        await user.click(screen.getByRole('button', { name: 'Continue' }))
        await user.click(await screen.findByRole('button', { name: 'Let it use the key' }))
        await screen.findByRole('heading', { name: 'Check files' })
        expect(api.plan.mock.calls.at(-1)![0][0]).toMatchObject({
            env: { TOKEN: { env: 'OPENAI_API_KEY', chosen: true } },
        })
    })

    it('stores nothing for an entry the engine refuses', async () => {
        const { api, user } = await open()
        api.plan.mockRejectedValueOnce(new Error('name must be lowercase'))
        await fill(user)
        await user.click(screen.getByRole('button', { name: 'Continue' }))
        expect(await screen.findByText(/name must be lowercase/)).toBeInTheDocument()
        expect(api.keys.store).not.toHaveBeenCalled()
        expect(screen.getByLabelText('Value of TOKEN')).toHaveValue('sk-very-secret')
    })

    it('never stores over the key of a server already saved under the name', async () => {
        const { api, user } = await open([SAVED])
        const plain = api.plan.getMockImplementation()!
        api.plan.mockImplementation(async entries => ({
            ...(await plain(entries)),
            changes: [{ path: 'mcp_servers.docs', before: 'program x', after: 'program y' }],
        }))
        await user.click(screen.getByRole('button', { name: 'Add a server' }))
        await type(user, 'Name', 'docs')
        await type(user, 'Program', 'npx')
        await user.click(screen.getByRole('button', { name: 'Add a variable' }))
        await type(user, 'Name of variable 1', 'T')
        await type(user, 'Value of T', 'v')
        await user.click(screen.getByRole('button', { name: 'Continue' }))
        await screen.findByRole('heading', { name: 'Check docs' })
        expect(api.keys.store).toHaveBeenCalledWith('mcp.docs.t.2', 'v')
        expect(screen.getByText(/already saved under this name/)).toBeInTheDocument()
    })

    it('fills the form from a pasted description without saving anything', async () => {
        const { api, calls, user } = await open()
        await user.click(screen.getByRole('button', { name: 'Add a server' }))
        await user.click(screen.getByRole('button', { name: 'Paste a description instead' }))
        const box = screen.getByLabelText(/The JSON from/)
        await user.click(box)
        await user.paste(
            '{"mcpServers":{"files":{"command":"npx","args":["-y"],"env":{"TOKEN":"sk-pasted"}}}}'
        )
        await user.click(screen.getByRole('button', { name: 'Fill the form' }))
        expect(screen.getByLabelText('Name')).toHaveValue('files')
        expect(screen.getByLabelText('Argument 1')).toHaveValue('-y')
        expect(box).toHaveValue('')
        expect(calls).toEqual([])
        expect(screen.getByLabelText('Where TOKEN comes from')).toHaveValue('new')
        await user.click(screen.getByRole('button', { name: 'Choose…' }))
        expect(screen.getByLabelText('Program')).toHaveValue('/opt/tools/npx')
        await user.click(screen.getByRole('button', { name: 'Continue' }))
        await screen.findByRole('heading', { name: 'Check files' })
        expect(api.keys.store).toHaveBeenCalledWith('mcp.files.token', 'sk-pasted')
        expect(JSON.stringify(api.plan.mock.calls)).not.toContain('sk-pasted')
    })
})
