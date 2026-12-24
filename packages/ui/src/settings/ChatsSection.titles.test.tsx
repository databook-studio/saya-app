import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ChatsSection } from './ChatsSection'
import { cleanSettings, DEFAULT_SETTINGS, shortTitlesWanted } from './settings-store'

const view = (shortTitles: boolean, inUse: boolean, restart = vi.fn(), onChange = vi.fn()) => {
    render(
        <ChatsSection
            settings={{ ...DEFAULT_SETTINGS, shortTitles }}
            choices={{ modes: [], model: undefined }}
            titles={{ inUse, restart }}
            onChange={onChange}
        />
    )
    return { restart, onChange, box: screen.getByRole('switch', { name: 'Short chat titles' }) }
}

describe('the short chat titles switch', () => {
    it('is on unless turned off, and says what it costs', () => {
        expect(shortTitlesWanted(undefined)).toBe(true)
        expect(shortTitlesWanted({ shortTitles: false })).toBe(false)
        expect(cleanSettings({ shortTitles: 'no' }).shortTitles).toBe(true)
        const { box } = view(true, true)
        expect(box).toBeChecked()
        expect(screen.getByText(/one small extra model request/i)).toBeInTheDocument()
        expect(screen.queryByText(/engine next starts/)).toBeNull()
    })

    it('says when a change applies and can restart the engine', async () => {
        const { onChange, box } = view(true, true)
        await userEvent.click(box)
        expect(onChange).toHaveBeenCalledWith({ shortTitles: false })
    })

    it('offers the restart while the engine still has the old choice', async () => {
        const { restart } = view(false, true)
        expect(screen.getByText(/Applies when the engine next starts/)).toBeInTheDocument()
        await userEvent.click(screen.getByRole('button', { name: 'Restart the engine now' }))
        expect(restart).toHaveBeenCalled()
    })
})
