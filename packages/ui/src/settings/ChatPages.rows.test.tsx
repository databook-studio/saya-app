import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { SettingsDialog } from './SettingsDialog'
import { DEFAULT_SETTINGS } from './settings-store'

const details = {
    instructionFiles: [],
    skills: [],
    context: null,
    memory: { enabled: true, mode: 'assisted', items: [{ id: 'pp-1', text: 'Prefer tabs.' }] },
    mcpServers: [{ name: 'docs', status: 'failed', tools: 0, error: 'could not start' }],
}

function open() {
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
            pages={{
                sessionId: 's1',
                folder: 'notes',
                details,
                grants: { list: async () => ({ grants: [] }), remove: vi.fn() },
                memory: { forget: vi.fn() },
                mcp: { setEnabled: vi.fn() },
            }}
            onClose={vi.fn()}
        />
    )
}

describe('Settings rows do not borrow the transcript row class', () => {
    it('MCP and memory rows use their own classes', async () => {
        open()
        await userEvent.click(screen.getByRole('tab', { name: /MCP/ }))
        const list = screen.getByRole('list', { name: 'MCP servers' })
        expect(list).toHaveClass('saya-settings-rows')
        const row = screen.getByRole('listitem', { name: 'docs' })
        expect(row).toHaveClass('saya-settings-row')
        expect(row).not.toHaveClass('saya-row')
        expect(row.querySelector('.saya-settings-row-main')).not.toBeNull()
        expect(row.querySelector('.saya-settings-row-error')).not.toBeNull()
        await userEvent.click(screen.getByRole('tab', { name: /Memory/ }))
        const item = screen.getByText('Prefer tabs.').closest('li')!
        expect(item).toHaveClass('saya-settings-row')
        expect(item).not.toHaveClass('saya-row')
    })
})
