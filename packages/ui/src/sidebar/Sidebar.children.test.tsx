import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { FEATURES } from '../../test/features'
import type { ChildMap } from '../state/children'
import { buildSidebar } from '../state/sidebar-model'
import { Sidebar } from './Sidebar'

const children: ChildMap = {
    c1: { id: 'c1', parentId: 'p', title: 'look around', status: 'running' },
    c2: { id: 'c2', parentId: 'p', title: 'check tests', status: 'failed' },
    c3: { id: 'c3', parentId: 'p', title: 'old helper', status: 'cancelled' },
    c4: { id: 'c4', parentId: 'p', title: 'tidy up', status: 'done', summary: 'tidied 3 files' },
}

function setup(activeId: string | undefined = undefined) {
    const onOpen = vi.fn()
    const list = {
        status: 'ready' as const,
        items: [{ sessionId: 'p', cwd: '/w', title: 'Parent chat' }],
    }
    render(
        <Sidebar
            controls={null}
            model={buildSidebar({
                list,
                open: [],
                current: '',
                recent: ['/w'],
                meta: {},
                needsYou: new Set<string>(),
                activeId,
                children,
            })}
            list={list}
            activeId={activeId}
            recent={['/w']}
            features={FEATURES}
            engine={{ state: 'ready', name: 'SAYA', version: '1' }}
            disabled={false}
            banner={undefined}
            searchSignal={0}
            newChatSignal={0}
            shortcuts={{ search: '⌘K', newChat: '⌘N' }}
            open
            resizer={null}
            onNewIn={vi.fn()}
            onRetry={vi.fn()}
            onAbout={vi.fn()}
            onOpenFolder={vi.fn()}
            actions={{
                onOpen,
                onRename: vi.fn(),
                onPin: vi.fn(),
                onArchive: vi.fn(),
                onDelete: vi.fn(),
            }}
        />
    )
    return { onOpen }
}

describe('Sidebar: helper chats', () => {
    it('nests the helpers under their parent, each with its status in words', () => {
        setup()
        const group = screen.getByRole('list', { name: 'Worker chats of Parent chat' })
        const names = within(group)
            .getAllByRole('button')
            .map(b => b.textContent)
        expect(names).toEqual(['look around', 'check tests', 'old helper', 'tidy up'])
        for (const label of [
            'Worker running',
            'Worker failed',
            'Worker cancelled',
            'Worker finished',
        ])
            expect(within(group).getByRole('img', { name: label })).toBeInTheDocument()
    })

    it('opens a helper like any chat', async () => {
        const { onOpen } = setup()
        await userEvent.click(screen.getByRole('button', { name: /look around/ }))
        expect(onOpen).toHaveBeenCalledWith('c1')
    })

    it('marks the helper in view as current', () => {
        setup('c2')
        expect(screen.getByRole('button', { name: /check tests/ })).toHaveAttribute(
            'aria-current',
            'true'
        )
        expect(screen.getByRole('button', { name: /look around/ })).not.toHaveAttribute(
            'aria-current'
        )
    })

    it('shows what a finished helper reported as its tooltip', () => {
        setup()
        expect(screen.getByRole('button', { name: /tidy up/ })).toHaveAttribute(
            'title',
            'tidy up: tidied 3 files'
        )
    })
})
