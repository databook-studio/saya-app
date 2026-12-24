import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ComponentProps } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { buildSidebar, type SidebarInput } from '../state/sidebar-model'
import { emptySession, pushItem } from '../state/session-view'
import type { SessionListState } from '../state/types'
import { Sidebar } from './Sidebar'
import { FEATURES } from '../../test/features'

const list: SessionListState = {
    status: 'ready',
    items: [
        {
            sessionId: 'a',
            cwd: '/w/notes',
            title: 'Summarise notes',
            updatedAt: '2026-02-01T00:00:00Z',
        },
        {
            sessionId: 'b',
            cwd: '/w/notes',
            title: 'Rename drafts',
            updatedAt: '2026-01-01T00:00:00Z',
        },
        {
            sessionId: 'c',
            cwd: '/w/site',
            title: 'Fix the table',
            updatedAt: '2026-03-01T00:00:00Z',
        },
    ],
}

const model = (over: Partial<SidebarInput> = {}) =>
    buildSidebar({
        list,
        open: [],
        current: '/w/notes',
        recent: ['/w/notes', '/w/site'],
        meta: {},
        needsYou: new Set(),
        activeId: 'a',
        ...over,
    })

const asked = pushItem(emptySession('x', '/w/notes'), {
    kind: 'user',
    text: 'Asked something',
    origin: 'local',
})

function setup(over: Partial<ComponentProps<typeof Sidebar>> = {}) {
    const on = {
        onNewIn: vi.fn(),
        onRetry: vi.fn(),
        onAbout: vi.fn(),
        actions: {
            onOpen: vi.fn(),
            onRename: vi.fn(),
            onPin: vi.fn(),
            onArchive: vi.fn(),
            onDelete: vi.fn(),
        },
    }
    const view = render(
        <Sidebar
            controls={<button type="button">ctl</button>}
            model={model({ open: [asked] })}
            list={list}
            activeId="a"
            recent={['/w/notes', '/w/site']}
            features={FEATURES}
            engine={{ state: 'ready', name: 'Saya', version: '0.5.8' }}
            disabled={false}
            banner={undefined}
            searchSignal={0}
            newChatSignal={0}
            shortcuts={{ search: '⌘K', newChat: '⌘N' }}
            open
            onOpenFolder={undefined}
            resizer={<i data-testid="rz" />}
            {...on}
            {...over}
        />
    )
    return { ...on, ...view }
}

describe('Sidebar', () => {
    it('is a navigation landmark with nav rows, folders and their chats', () => {
        setup()
        const nav = screen.getByRole('navigation', { name: 'Sessions' })
        for (const name of ['New chat', 'Skills', 'More'])
            expect(within(nav).getByRole('button', { name })).toBeInTheDocument()
        expect(within(nav).getByRole('region', { name: 'Folder notes' })).toBeInTheDocument()
        expect(within(nav).getByRole('region', { name: 'Folder site' })).toBeInTheDocument()
        expect(screen.getByRole('button', { name: /^Summarise notes/ })).toHaveAttribute(
            'aria-current',
            'true'
        )
        expect(screen.getByTestId('rz')).toBeInTheDocument()
    })

    it('does not offer Skills: the engine does not list them yet', () => {
        setup()
        expect(screen.getByRole('button', { name: 'Skills' })).toBeDisabled()
    })

    it('opens a chat and starts one in a folder from its heading', async () => {
        const on = setup()
        await userEvent.click(screen.getByRole('button', { name: /^Fix the table/ }))
        expect(on.actions.onOpen).toHaveBeenCalledWith('c')
        await userEvent.click(screen.getByRole('button', { name: 'New chat in site' }))
        expect(on.onNewIn).toHaveBeenLastCalledWith('/w/site')
    })

    it('collapses a folder from its heading', async () => {
        setup()
        const heading = screen.getByRole('button', { name: 'site' })
        expect(heading).toHaveAttribute('aria-expanded', 'true')
        await userEvent.click(heading)
        expect(heading).toHaveAttribute('aria-expanded', 'false')
        expect(screen.queryByRole('button', { name: /^Fix the table/ })).toBeNull()
    })

    it('always shows a search box at the top and filters chats by title across folders', async () => {
        setup()
        const box = screen.getByRole('searchbox', { name: 'Search chats' })
        const nav = screen.getByRole('navigation', { name: 'Sessions' })
        // The first thing in the sidebar after the title row.
        expect(nav.querySelector('input')).toBe(box)
        await userEvent.type(box, 'table')
        expect(screen.getByRole('button', { name: /^Fix the table/ })).toBeInTheDocument()
        expect(screen.queryByRole('button', { name: /^Rename drafts/ })).toBeNull()
        await userEvent.clear(box)
        await userEvent.type(box, 'zzz')
        expect(screen.getByText('No chats match.')).toBeInTheDocument()
        await userEvent.keyboard('{Escape}')
        expect(box).toHaveValue('')
        expect(screen.getByRole('button', { name: /^Rename drafts/ })).toBeInTheDocument()
    })

    it('also finds chats by their cached transcript text, asking the host search once per query', async () => {
        const searchText = vi.fn((query: string) => new Set(query === 'budget' ? ['b'] : []))
        setup({ searchText })
        await userEvent.type(screen.getByRole('searchbox', { name: 'Search chats' }), 'budget')
        expect(screen.getByRole('button', { name: /^Rename drafts/ })).toBeInTheDocument()
        expect(screen.queryByRole('button', { name: /^Fix the table/ })).toBeNull()
        expect(searchText).toHaveBeenLastCalledWith('budget')
    })

    it('focuses the search box when the shortcut signal counts up', () => {
        const view = setup()
        const box = screen.getByRole('searchbox', { name: 'Search chats' })
        expect(box).not.toHaveFocus()
        view.rerender(
            <Sidebar
                controls={null}
                model={model()}
                list={list}
                activeId="a"
                recent={[]}
                features={FEATURES}
                engine={{ state: 'ready', name: 'Saya', version: undefined }}
                disabled={false}
                banner={undefined}
                searchSignal={1}
                newChatSignal={0}
                shortcuts={{ search: '⌘K', newChat: '⌘N' }}
                open
                onOpenFolder={undefined}
                resizer={null}
                onNewIn={vi.fn()}
                actions={view.actions}
                onRetry={vi.fn()}
                onAbout={vi.fn()}
            />
        )
        expect(screen.getByRole('searchbox')).toHaveFocus()
    })

    it('copies a chat id from its menu', async () => {
        const writeText = vi.fn().mockResolvedValue(undefined)
        Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
        setup()
        await userEvent.click(screen.getByRole('button', { name: 'Actions for Fix the table' }))
        await userEvent.click(await screen.findByRole('menuitem', { name: 'Copy chat id' }))
        expect(writeText).toHaveBeenCalledWith('c')
        Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true })
    })

    it('cannot delete a live chat when the engine cannot close it, and cannot open a recorded one without load', async () => {
        setup({ features: { ...FEATURES, load: false, close: false, image: false } })
        expect(screen.getByRole('button', { name: /^Fix the table/ })).toBeDisabled()
        await userEvent.click(screen.getByRole('button', { name: 'Actions for Asked something' }))
        expect(await screen.findByRole('menuitem', { name: /^Delete/ })).toHaveAttribute(
            'data-disabled'
        )
    })

    it('shows loading and a failed list with a retry', async () => {
        const on = setup({
            list: { status: 'error', message: 'index unavailable' },
            model: model({ list: { status: 'idle' }, recent: [], current: '' }),
        })
        expect(screen.getByRole('alert')).toHaveTextContent('index unavailable')
        await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
        expect(on.onRetry).toHaveBeenCalled()
    })

    it('shows loading while the list loads', () => {
        setup({
            list: { status: 'loading' },
            model: model({ list: { status: 'idle' }, recent: [], current: '' }),
        })
        expect(screen.getByRole('status')).toHaveTextContent('Loading chats')
    })

    it('says a folder has no chats yet', () => {
        setup({
            model: model({ list: { status: 'ready', items: [] }, current: '/w/empty', recent: [] }),
        })
        expect(screen.getByText('No chats yet.')).toBeInTheDocument()
    })

    it('disables creating and opening while the engine is not ready', () => {
        setup({ disabled: true, model: model({ open: [asked] }) })
        expect(screen.getByRole('button', { name: 'New chat' })).toBeDisabled()
        expect(screen.getByRole('button', { name: /^Fix the table/ })).toBeDisabled()
    })

    it('has the engine row with a banner slot, Settings unavailable and the two dialogs', async () => {
        const action = vi.fn()
        const on = setup({ banner: { label: 'Relaunch to update', onAction: action } })
        await userEvent.click(screen.getByRole('button', { name: 'Relaunch to update' }))
        expect(action).toHaveBeenCalled()
        await userEvent.click(screen.getByRole('button', { name: 'Saya menu' }))
        expect(await screen.findByRole('menuitem', { name: 'Settings' })).toHaveAttribute(
            'data-disabled'
        )
        await userEvent.click(screen.getByRole('menuitem', { name: 'Engine diagnostics' }))
        expect(on.onAbout).toHaveBeenCalledWith('diagnostics')
    })

    it('opens Settings from both menus when the shell provides it, with its shortcut', async () => {
        const open = vi.fn()
        setup({ onSettings: open })
        await userEvent.click(screen.getByRole('button', { name: 'More' }))
        const item = await screen.findByRole('menuitem', { name: /^Settings/ })
        expect(item).toHaveTextContent('⌘,')
        await userEvent.click(item)
        expect(open).toHaveBeenCalledTimes(1)
        await userEvent.click(screen.getByRole('button', { name: 'Saya menu' }))
        const footer = await screen.findByRole('menuitem', { name: /^Settings/ })
        expect(footer).not.toHaveAttribute('data-disabled')
        await userEvent.click(footer)
        expect(open).toHaveBeenCalledTimes(2)
    })

    it('offers Open folder only when the host can pick one', async () => {
        const open = vi.fn()
        const on = setup({ onOpenFolder: open })
        await userEvent.click(screen.getByRole('button', { name: 'More' }))
        await userEvent.click(await screen.findByRole('menuitem', { name: 'Open folder…' }))
        expect(open).toHaveBeenCalled()
        await userEvent.click(screen.getByRole('button', { name: 'More' }))
        await userEvent.click(await screen.findByRole('menuitem', { name: 'About Saya' }))
        expect(on.onAbout).toHaveBeenCalledWith('about')
    })

    it('is hidden when closed', () => {
        setup({ open: false })
        expect(screen.queryByRole('navigation')).toBeNull()
    })
})
