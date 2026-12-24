import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { fakeKeys, v2Api, v1Api } from '../../test/providers-fakes'
import { SettingsDialog } from './SettingsDialog'
import { DEFAULT_SETTINGS } from './settings-store'
import type { ProvidersPage } from './host-types'

function open(api: ProvidersPage['api']) {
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
            providers={{ api, keys: fakeKeys(), restart: vi.fn() }}
            onClose={vi.fn()}
        />
    )
}

describe('Settings: Permissions and the bypass opt-in', () => {
    it('has a Permissions page for the opt-in even before a chat is open', async () => {
        open(
            v2Api({
                settings: vi.fn(async () => ({
                    values: [],
                    allowBypassInEditors: { value: false, layer: 'default', editable: true },
                })),
            } as never)
        )
        await userEvent.click(screen.getByRole('tab', { name: 'Permissions' }))
        expect(
            await screen.findByRole('switch', { name: 'Allow Bypass permissions in chats' })
        ).toBeInTheDocument()
    })

    it('has no Permissions page on an engine without setup v2', () => {
        open(v1Api())
        expect(screen.queryByRole('tab', { name: 'Permissions' })).toBeNull()
    })
})
