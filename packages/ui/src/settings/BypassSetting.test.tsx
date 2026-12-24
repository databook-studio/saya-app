import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { v2Api } from '../../test/providers-fakes'
import type { SetupApiV2 } from '../setup/types'
import { BypassSetting } from './BypassSetting'

const setting = (over: Record<string, unknown> = {}) => ({
    values: [],
    allowBypassInEditors: { value: false, layer: 'default', editable: true, ...over },
})

function mount(settings: unknown = setting()) {
    const api = v2Api({ settings: vi.fn(async () => settings) } as never) as SetupApiV2
    const restart = vi.fn()
    render(<BypassSetting api={api} restart={restart} />)
    return { api, restart }
}
const toggle = () => screen.findByRole('switch', { name: 'Allow Bypass permissions in chats' })

describe('BypassSetting', () => {
    it('says what bypass does and what still applies', async () => {
        mount()
        expect(await toggle()).not.toBeChecked()
        expect(
            screen.getByText(
                'Saya edits files and runs commands without asking you first. Deny rules and privacy rules still apply. Turn on only for folders you trust.'
            )
        ).toBeInTheDocument()
    })

    it('shows nothing when the engine has no such setting', async () => {
        const { api } = mount({ values: [] })
        await waitFor(() => expect(api.settings).toHaveBeenCalled())
        expect(screen.queryByRole('switch')).toBeNull()
    })

    it('is read-only when another layer owns it, and says which', async () => {
        mount(setting({ value: true, layer: 'project', editable: false }))
        expect(await toggle()).toBeDisabled()
        expect(await toggle()).toBeChecked()
        expect(screen.getByText(/Set by/)).toBeInTheDocument()
    })

    it('reviews the change, writes it, then restarts the engine', async () => {
        const { api, restart } = mount()
        await userEvent.click(await toggle())
        expect(await screen.findByText(/What will change in your settings/)).toBeInTheDocument()
        expect(api.plan).toHaveBeenCalledWith({ settings: { allowBypassInEditors: true } })
        expect(api.apply).not.toHaveBeenCalled()
        await userEvent.click(screen.getByRole('button', { name: 'Save' }))
        await waitFor(() => expect(restart).toHaveBeenCalled())
        expect(api.apply).toHaveBeenCalledWith('plan-1')
    })

    it('writes nothing when the review is left with Back', async () => {
        const { api, restart } = mount()
        await userEvent.click(await toggle())
        await userEvent.click(await screen.findByRole('button', { name: 'Back' }))
        expect(api.apply).not.toHaveBeenCalled()
        expect(restart).not.toHaveBeenCalled()
        expect(await toggle()).not.toBeChecked()
    })
})
