import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { chatChoices } from './chat-choices'
import { ChatsSection, type ChatChoices } from './ChatsSection'
import { cleanSettings, DEFAULT_SETTINGS } from './settings-store'
import { emptySession } from '../state/session-view'
import type { StoreState } from '../state/types'

const effort = {
    type: 'select' as const,
    id: 'effort',
    name: 'Effort',
    currentValue: 'adaptive',
    options: ['adaptive', 'low', 'high'].map(v => ({ value: v, name: v })),
}

describe('default effort setting', () => {
    it('is kept when valid and bounded like the other choices', () => {
        expect(DEFAULT_SETTINGS.defaultEffort).toBeUndefined()
        expect(cleanSettings({ defaultEffort: 'high' }).defaultEffort).toBe('high')
        expect(cleanSettings({ defaultEffort: '' }).defaultEffort).toBeUndefined()
        expect(cleanSettings({ defaultEffort: 'x'.repeat(201) }).defaultEffort).toBeUndefined()
        expect(cleanSettings({ defaultEffort: 3 }).defaultEffort).toBeUndefined()
    })

    it('chatChoices reads the effort option from any open chat', () => {
        const view = { ...emptySession('s1', '/w'), configOptions: [effort] }
        const state = { activeId: undefined, sessions: { s1: view } } as unknown as StoreState
        expect(chatChoices(state).effort?.options).toHaveLength(3)
    })
})

describe('ChatsSection: effort', () => {
    const choices = (over: Partial<ChatChoices> = {}): ChatChoices => ({
        modes: [{ id: 'ask', name: 'Ask' }],
        model: undefined,
        effort,
        ...over,
    })

    it('offers the engine effort values and saves the choice', async () => {
        const onChange = vi.fn()
        render(<ChatsSection settings={DEFAULT_SETTINGS} choices={choices()} onChange={onChange} />)
        const select = screen.getByRole('combobox', { name: 'Reasoning effort' })
        await userEvent.selectOptions(select, 'high')
        expect(onChange).toHaveBeenCalledWith({ defaultEffort: 'high' })
    })

    it('is disabled with a hint when no open chat has an effort option', () => {
        render(
            <ChatsSection
                settings={DEFAULT_SETTINGS}
                choices={choices({ effort: undefined })}
                onChange={vi.fn()}
            />
        )
        expect(screen.getByRole('combobox', { name: 'Reasoning effort' })).toBeDisabled()
    })
})
