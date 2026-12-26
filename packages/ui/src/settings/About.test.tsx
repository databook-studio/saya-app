import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { SettingsDialog } from './SettingsDialog'
import { DEFAULT_SETTINGS } from './settings-store'
import type { AboutHost } from './host-types'

function open(about: AboutHost | undefined, canTray = false, onChange = vi.fn()) {
    render(
        <SettingsDialog
            settings={DEFAULT_SETTINGS}
            onChange={onChange}
            choices={{ modes: [], model: undefined }}
            shortcuts={[]}
            engine={{ state: 'ready', name: 'SAYA', version: '0.5.8' }}
            engineHost={undefined}
            aboutHost={about}
            canNotify={false}
            canKeepAwake={false}
            canTray={canTray}
            pages={{ sessionId: undefined, folder: '', details: undefined }}
            onClose={vi.fn()}
        />
    )
    return onChange
}

describe('Settings > About', () => {
    it('shows the app, the engine and its commit, the build, licenses and the update note', async () => {
        open({
            info: async () => ({
                appVersion: '0.1.0',
                engineVersion: '0.5.8',
                engineCommit: 'b0876d26',
                build: 'release',
            }),
        })
        await userEvent.click(screen.getByRole('tab', { name: 'About' }))
        expect(await screen.findByText('0.1.0 Beta')).toBeInTheDocument()
        expect(screen.getByText('0.5.8 (b0876d26)')).toBeInTheDocument()
        expect(screen.getByText('Release')).toBeInTheDocument()
        expect(screen.getByText(/© 2026 DataBook Studio/)).toBeInTheDocument()
        expect(screen.getByText(/open source under the Apache License 2\.0/)).toBeInTheDocument()
        expect(screen.getByText(/other open-source software/)).toBeInTheDocument()
        expect(screen.queryByText(/all rights reserved/i)).not.toBeInTheDocument()
        expect(screen.getByText('Updates: not available in this build')).toBeInTheDocument()
    })

    it('opens the third-party notices on request, as plain text', async () => {
        const notices = vi.fn(async () => 'Third-party notices\n<b>a 1.0.0: MIT</b>')
        open({ info: async () => ({ appVersion: '0.1.0', build: 'release' }), notices })
        await userEvent.click(screen.getByRole('tab', { name: 'About' }))
        const button = screen.getByRole('button', { name: 'Third-party notices' })
        expect(button).toHaveAttribute('aria-expanded', 'false')
        expect(notices).not.toHaveBeenCalled()
        await userEvent.click(button)
        const list = await screen.findByLabelText('Third-party notices text')
        expect(list).toHaveTextContent('<b>a 1.0.0: MIT</b>')
        expect(list).toHaveAttribute('tabindex', '0')
        await userEvent.click(button)
        expect(screen.queryByLabelText('Third-party notices text')).not.toBeInTheDocument()
    })

    it('says so when the notices cannot be read', async () => {
        const info = async () => ({ appVersion: '0.1.0', build: 'release' as const })
        open({ info, notices: () => Promise.reject(new Error('no')) })
        await userEvent.click(screen.getByRole('tab', { name: 'About' }))
        await userEvent.click(screen.getByRole('button', { name: 'Third-party notices' }))
        expect(await screen.findByText('The notices could not be read.')).toBeInTheDocument()
    })

    it('falls back to the version the engine reported when the host has no facts', async () => {
        open(undefined)
        await userEvent.click(screen.getByRole('tab', { name: 'About' }))
        expect(screen.getByText('0.5.8')).toBeInTheDocument()
        expect(screen.getByText('Updates: not available in this build')).toBeInTheDocument()
    })

    it('says so when the facts cannot be read', async () => {
        open({ info: () => Promise.reject(new Error('no')) })
        await userEvent.click(screen.getByRole('tab', { name: 'About' }))
        expect(await screen.findByText('The app details could not be read.')).toBeInTheDocument()
    })
})

describe('Settings > General menu-bar icon', () => {
    it('offers the switch only when the host has a menu-bar icon', async () => {
        open(undefined, false)
        expect(screen.queryByRole('switch', { name: /menu bar/i })).not.toBeInTheDocument()
    })

    it('hides and shows the icon', async () => {
        const onChange = open(undefined, true)
        const toggle = screen.getByRole('switch', { name: /menu bar/i })
        expect(toggle).toBeChecked()
        await userEvent.click(toggle)
        expect(onChange).toHaveBeenCalledWith({ menuBarIcon: false })
        expect(within(screen.getByRole('tabpanel')).getByText(/menu bar/i)).toBeInTheDocument()
    })

    it('names the system tray and the computer on Windows', () => {
        vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Windows NT 10.0)')
        open(undefined, true)
        expect(screen.getByRole('switch', { name: 'Show SAYA in the system tray' })).toBeChecked()
    })
})
