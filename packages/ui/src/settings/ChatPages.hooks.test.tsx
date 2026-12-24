import type { SessionDetails } from '@saya/acp-client'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { SettingsDialog } from './SettingsDialog'
import { DEFAULT_SETTINGS } from './settings-store'

const plain: SessionDetails = {
    instructionFiles: [],
    skills: [],
    context: null,
    memory: { enabled: false, mode: 'off', items: [] },
    mcpServers: [],
}

function open(details: SessionDetails | undefined) {
    render(
        <SettingsDialog
            settings={DEFAULT_SETTINGS}
            onChange={vi.fn()}
            choices={{ modes: [], model: undefined }}
            shortcuts={[]}
            engine={{ state: 'ready', name: 'Saya', version: '1' }}
            engineHost={undefined}
            canNotify={false}
            canKeepAwake={false}
            pages={{ sessionId: 's1', folder: 'notes', details }}
            onClose={vi.fn()}
        />
    )
}

describe('Settings > Hooks', () => {
    it('has no Hooks page when the engine sent no hooks', () => {
        open(plain)
        expect(screen.queryByRole('tab', { name: 'Hooks' })).not.toBeInTheDocument()
    })

    it('has no Hooks page for an empty list either', () => {
        open({ ...plain, hooks: [] })
        expect(screen.queryByRole('tab', { name: 'Hooks' })).not.toBeInTheDocument()
    })

    it('lists each hook read-only with its event, matcher, command and source', async () => {
        open({
            ...plain,
            hooks: [
                {
                    event: 'pre_tool_use',
                    matcher: 'shell',
                    command: 'lint.sh --fast',
                    source: 'user',
                },
                { event: 'stop', command: './notify', source: 'project' },
            ],
        })
        await userEvent.click(screen.getByRole('tab', { name: 'Hooks' }))
        const list = screen.getByRole('list', { name: 'Hooks' })
        const first = within(list).getByRole('listitem', { name: 'Before a tool runs shell' })
        expect(within(first).getByText('Before a tool runs')).toBeInTheDocument()
        expect(within(first).getByText('lint.sh --fast')).toBeInTheDocument()
        expect(within(first).getByText('Your settings')).toBeInTheDocument()
        const second = within(list).getByRole('listitem', { name: 'When a turn ends' })
        expect(within(second).getByText('This project')).toBeInTheDocument()
        expect(screen.queryByRole('switch')).not.toBeInTheDocument()
        expect(within(list).queryByRole('button')).not.toBeInTheDocument()
    })

    it('words every engine event readably and falls back for an unknown one', async () => {
        const events = [
            'pre_tool_use',
            'post_tool_use',
            'stop',
            'session_start',
            'session_end',
            'permission_request',
            'some_new_event',
        ]
        open({
            ...plain,
            hooks: events.map(event => ({ event, command: 'x.sh', source: 'user' as const })),
        })
        await userEvent.click(screen.getByRole('tab', { name: 'Hooks' }))
        const labels = within(screen.getByRole('list', { name: 'Hooks' }))
            .getAllByRole('listitem')
            .map(item => item.getAttribute('aria-label'))
        expect(labels).toEqual([
            'Before a tool runs',
            'After a tool runs',
            'When a turn ends',
            'When a chat starts',
            'When a chat ends',
            'When a tool asks permission',
            'Some new event',
        ])
    })
})
