import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { fakeKeys, v2Api } from '../../test/providers-fakes'
import { SettingsDialog } from './SettingsDialog'
import { DEFAULT_SETTINGS } from './settings-store'

function open(onClose = vi.fn()) {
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
            pages={{ sessionId: undefined, folder: 'notes', details: undefined }}
            providers={{ api: v2Api(), keys: fakeKeys(), restart: vi.fn() }}
            onClose={onClose}
        />
    )
    return onClose
}

const tab = (name: string) => screen.getByRole('tab', { name })

describe('the Settings frame', () => {
    it('lists the pages under App, AI, Agent and About', () => {
        open()
        const list = screen.getByRole('tablist')
        expect(
            within(list)
                .getAllByRole('tab')
                .map(t => t.textContent)
        ).toEqual(['General', 'Chats', 'Shortcuts', 'Providers', 'Permissions', 'Engine', 'About'])
        for (const heading of ['App', 'AI', 'Agent', 'About'])
            expect(within(list).getByText(heading, { selector: '[role=presentation]' }))
    })

    it('titles the page in view with what it is for', async () => {
        open()
        expect(screen.getByRole('heading', { level: 2, name: 'General' })).toBeInTheDocument()
        await userEvent.click(tab('Shortcuts'))
        expect(screen.getByRole('heading', { level: 2, name: 'Shortcuts' })).toBeInTheDocument()
    })

    it('closes with the X at the top, and with Escape', async () => {
        const onClose = open()
        await userEvent.click(screen.getByRole('button', { name: 'Close settings' }))
        expect(onClose).toHaveBeenCalledTimes(1)
        await userEvent.keyboard('{Escape}')
        expect(onClose).toHaveBeenCalledTimes(2)
    })

    it('starts on the selected page in the list and moves with the arrows, across groups', async () => {
        open()
        expect(tab('General')).toHaveFocus()
        await userEvent.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}')
        expect(tab('Providers')).toHaveFocus()
        expect(tab('Providers')).toHaveAttribute('aria-selected', 'true')
        await userEvent.keyboard('{ArrowUp}')
        expect(tab('Shortcuts')).toHaveFocus()
    })

    it('opens a page over the list and comes back to it (a narrow window)', async () => {
        open()
        const body = () => document.querySelector('.saya-settings-body')!
        expect(body()).toHaveAttribute('data-view', 'nav')
        await userEvent.click(tab('Shortcuts'))
        expect(body()).toHaveAttribute('data-view', 'page')
        await userEvent.click(screen.getByRole('button', { name: 'Back to Settings' }))
        expect(body()).toHaveAttribute('data-view', 'nav')
        expect(tab('Shortcuts')).toHaveFocus()
    })
})
