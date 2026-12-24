import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ChatsSection } from './ChatsSection'
import { DEFAULT_SETTINGS } from './settings-store'

const choices = {
    modes: [],
    model: {
        type: 'select' as const,
        id: 'model',
        name: 'Model',
        currentValue: 'talker',
        options: [
            { value: 'talker', name: 'talker' },
            { value: 'painter', name: 'painter', facts: { chat: false as const } },
        ],
    },
}

const options = (defaultModel?: string) => {
    const view = render(
        <ChatsSection
            settings={{ ...DEFAULT_SETTINGS, defaultModel }}
            choices={choices}
            onChange={vi.fn()}
        />
    )
    const list = screen.getByRole('combobox', { name: 'Model' })
    const names = Array.from(list.querySelectorAll('option'), o => o.textContent)
    view.unmount()
    return names
}

describe('the default model list', () => {
    it('leaves out what cannot chat, unless it is already the choice', () => {
        expect(options()).toEqual(["The engine's choice", 'talker'])
        expect(options('painter')).toContain('painter (cannot chat)')
    })
})
