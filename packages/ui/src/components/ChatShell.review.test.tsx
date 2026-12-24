import type { AcpClient, MemoryPair } from '@saya/acp-client'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { scriptedSetup } from '../../test/fake-engine'
import { fakeFiles } from '../dev/fake-workspace'
import type { GitHost } from '../panel/host-types'
import { DEFAULT_SETTINGS } from '../settings/settings-store'
import type { ShipHost } from '../ship'
import { ChatShell } from './ChatShell'
import type { ChatHost } from './types'

type Setup = { pair: MemoryPair; client: AcpClient }

const PATCH = '@@ -1,2 +1,2 @@\n keep\n-old\n+new\n'
const git = (): GitHost => ({
    status: async () => ({
        changes: [{ path: 'summary.md', status: 'M', added: 1, removed: 1 }],
        truncated: false,
    }),
    diff: async () => ({ text: PATCH, truncated: false }),
})

async function mount(h: Partial<ChatHost>, initialPane?: 'changes') {
    const setup: Setup = scriptedSetup(1)
    const host: ChatHost = { openExternal: vi.fn(), files: fakeFiles, git: git(), ...h }
    render(
        <ChatShell
            client={setup.client}
            workspace="/work/notes"
            host={host}
            initialPane={initialPane}
        />
    )
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Message' })).toBeEnabled())
    return host
}

const say = (text: string) =>
    userEvent.type(screen.getByRole('combobox', { name: 'Message' }), `${text}{Enter}`)

beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn()
})

describe('ChatShell: review', () => {
    it('puts a comment on a diff line into the composer as a quoted reference, unsent', async () => {
        await mount({}, 'changes')
        await userEvent.click(await screen.findByRole('button', { name: /summary\.md/ }))
        await userEvent.click(await screen.findByRole('button', { name: 'Comment on line 2' }))
        await userEvent.type(screen.getByRole('textbox', { name: 'Comment on line 2' }), 'Say why')
        await userEvent.click(screen.getByRole('button', { name: 'Add comment' }))
        const composer = screen.getByRole('combobox', { name: 'Message' })
        expect(composer).toHaveValue('> `summary.md:2` +new\nSay why')
        expect(screen.queryByRole('textbox', { name: 'Comment on line 2' })).toBeNull()
    })

    it('keeps what was already typed and adds the comment after it', async () => {
        await mount({}, 'changes')
        await userEvent.type(screen.getByRole('combobox', { name: 'Message' }), 'Please look')
        await userEvent.click(await screen.findByRole('button', { name: /summary\.md/ }))
        await userEvent.click(await screen.findByRole('button', { name: 'Comment on line 1' }))
        await userEvent.type(screen.getByRole('textbox', { name: 'Comment on line 1' }), 'ok?')
        await userEvent.click(screen.getByRole('button', { name: 'Add comment' }))
        expect(screen.getByRole('combobox', { name: 'Message' })).toHaveValue(
            'Please look\n\n> `summary.md:1`  keep\nok?'
        )
    })

    it("opens the Changes pane on a file from the turn's change card", async () => {
        await mount({})
        await say('update the summary')
        await userEvent.click(await screen.findByRole('button', { name: 'Allow once' }))
        const card = await screen.findByRole('region', { name: 'Changes this turn' })
        expect(screen.queryByRole('heading', { name: 'Changes' })).toBeNull()
        await userEvent.click(within(card).getByRole('button', { name: /summary\.md/ }))
        expect(await screen.findByRole('heading', { name: 'Changes' })).toBeInTheDocument()
        const file = screen
            .getByRole('list', { name: 'Changed files' })
            .querySelector('[data-focused="true"]')
        expect(file).not.toBeNull()
    })
})

describe('ChatShell: publishing', () => {
    const ship = (over: Partial<ShipHost> = {}): ShipHost => ({
        push: vi.fn(async () => ({ pushed: true, branch: 'feature/x', remote: 'origin' })),
        createPr: vi.fn(async () => ({ created: true, url: null })),
        prStatus: vi.fn(async () => ({
            state: 'OPEN' as const,
            url: 'https://github.com/o/r/pull/3',
            checks: 'failing' as const,
        })),
        openPr: vi.fn(),
        ...over,
    })

    beforeEach(() => void vi.spyOn(document, 'hasFocus').mockReturnValue(true))

    const asked = {
        load: async () => ({ ...DEFAULT_SETTINGS, checkPullRequests: true }),
        save: vi.fn(),
    }

    it('does not contact GitHub until the user turns the check on in Settings', async () => {
        const host = ship()
        await mount({ ship: host })
        await waitFor(() => expect(screen.getByRole('combobox', { name: 'Message' })).toBeEnabled())
        expect(host.prStatus).not.toHaveBeenCalled()
        await userEvent.click(screen.getByRole('button', { name: 'More' }))
        await userEvent.click(await screen.findByRole('menuitem', { name: /Settings/ }))
        const toggle = await screen.findByRole('switch', {
            name: 'Check pull requests on GitHub',
        })
        expect(toggle).not.toBeChecked()
        expect(screen.getByText(/asks GitHub.*once a minute/)).toBeInTheDocument()
        await userEvent.click(toggle)
        await waitFor(() => expect(host.prStatus).toHaveBeenCalledWith('/work/notes'))
    })

    it('shows the chat branch pull request in the header and opens it on click', async () => {
        const host = ship()
        await mount({ ship: host, settings: asked })
        const chip = await screen.findByRole('button', {
            name: /Pull request open, checks failing/,
        })
        await userEvent.click(chip)
        expect(host.openPr).toHaveBeenCalledWith('https://github.com/o/r/pull/3')
        expect(host.prStatus).toHaveBeenCalledWith('/work/notes')
    })

    it('has no chip without a host member for it or without a pull request', async () => {
        await mount({ ship: ship({ prStatus: vi.fn(async () => null) }), settings: asked })
        await waitFor(() => expect(screen.getByRole('combobox', { name: 'Message' })).toBeEnabled())
        expect(screen.queryByRole('button', { name: /Pull request/ })).toBeNull()
    })

    it('offers Push branch and Create PR in the Changes pane', async () => {
        const host = ship()
        await mount({ ship: host }, 'changes')
        await userEvent.click(await screen.findByRole('button', { name: 'Push branch' }))
        expect(host.push).toHaveBeenCalledWith('/work/notes')
        expect(screen.getByRole('button', { name: 'Create PR' })).toBeInTheDocument()
    })

    it('has neither without the host member', async () => {
        await mount({}, 'changes')
        await screen.findByRole('heading', { name: 'Working tree' })
        expect(screen.queryByRole('button', { name: 'Push branch' })).toBeNull()
    })
})
