import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { box, engine, memory, mount, sent } from '../../test/no-folder-shell'

const PROJECT = '/home/me/tool'
const group = () => screen.queryByRole('group', { name: 'Suggestions' })
const button = (name: string) => screen.findByRole('button', { name })
const files = (...names: string[]) => ({
    list: vi.fn(async () => ({
        entries: names.map(name => ({ name, dir: false })),
        truncated: false,
    })),
    read: vi.fn(),
})

async function inFolder(names: string[]) {
    const setup = engine()
    const pickWorkspace = vi.fn(async () => PROJECT)
    const mounted = await mount(setup, { files: files(...names), pickWorkspace })
    await userEvent.click(await screen.findByRole('button', { name: 'Choose a folder' }))
    return { setup, ...mounted }
}

describe('suggestions on the start screen', () => {
    it('offers everyday work without a folder, fills the box and sends nothing', async () => {
        const setup = engine()
        await mount(setup)
        await userEvent.click(await button('Draft a letter'))
        const message = await box()
        await waitFor(() =>
            expect(message).toHaveValue('Draft a letter. It is to: \nIt is about: ')
        )
        expect(message).toHaveFocus()
        expect(group()).not.toBeInTheDocument()
        expect(sent(setup, 'session/new')).toEqual([])
        expect(sent(setup, 'session/prompt')).toEqual([])
    })

    it('offers code work in a code project and picks Plan mode for planning', async () => {
        const { setup, store } = await inFolder(['Cargo.toml'])
        await userEvent.click(await button('Plan a change first'))
        expect(store.getSnapshot().draft.mode).toBe('plan')
        expect(((await box()) as HTMLTextAreaElement).value).toContain('make a plan')
        expect(sent(setup, 'session/prompt')).toEqual([])
    })

    it('leaves the mode alone for the others', async () => {
        const { store } = await inFolder(['Cargo.toml'])
        await userEvent.click(await button('Explain this project'))
        expect(store.getSnapshot().draft.mode).toBeUndefined()
    })

    it('offers to tidy a folder that is not code', async () => {
        await inFolder(['notes.docx'])
        expect(await button('Tidy this folder')).toBeInTheDocument()
        expect(screen.queryByRole('button', { name: 'Explain this project' })).toBeNull()
    })

    it('is gone once something is typed and back when the box is emptied', async () => {
        await mount(engine())
        await button('Draft a letter')
        await userEvent.type(await box(), 'h')
        expect(group()).not.toBeInTheDocument()
        await userEvent.clear(await box())
        expect(group()).toBeInTheDocument()
    })

    it('can be turned off', async () => {
        await mount(engine(), { settings: memory({ startSuggestions: false }) })
        await screen.findByRole('heading', { name: 'What should we work on?' })
        await new Promise(resolve => setTimeout(resolve, 20))
        expect(group()).not.toBeInTheDocument()
    })

    it('says SAYA is for code and everyday work', async () => {
        await mount(engine())
        expect(await screen.findByText(/code and with everyday work/)).toBeInTheDocument()
    })
})
