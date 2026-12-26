import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { SetupApiV2 } from '../setup/types'
import { SettingSwitch } from './SettingSwitch'

const api = (memoryChoices?: object) =>
    ({
        settings: vi.fn(async () => ({ values: [], ...(memoryChoices ? { memoryChoices } : {}) })),
        plan: vi.fn(async () => ({
            planId: 'p1',
            file: '/cfg/config.toml',
            created: false,
            changes: [{ path: 'memory.choices', before: 'true', after: 'false' }],
        })),
    }) as unknown as SetupApiV2

const view = (a: SetupApiV2) =>
    render(
        <SettingSwitch
            api={a}
            restart={() => undefined}
            field="memoryChoices"
            label="Remember choices in chats"
            hint="h"
        />
    )

describe('the memory switch', () => {
    it('plans the change for review', async () => {
        const a = api({ value: true, layer: 'default', editable: true })
        view(a)
        const toggle = await screen.findByRole('switch', { name: 'Remember choices in chats' })
        expect(toggle).toBeChecked()
        await userEvent.click(toggle)
        expect(await screen.findByText(/Ask before remembering a choice/)).toBeInTheDocument()
        expect(a.plan).toHaveBeenCalledWith({ settings: { memoryChoices: false } })
    })

    it('is not there when the engine reports no such setting', async () => {
        const a = api()
        const { container } = view(a)
        await vi.waitFor(() => expect(a.settings).toHaveBeenCalled())
        expect(container).toBeEmptyDOMElement()
    })
})
