import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { box, engine, listed, memory, mount, sent, sidebar } from '../../test/no-folder-shell'

const saved = {
    prompts: [{ id: 'a', name: 'Weekly report', text: 'Write the weekly report.' }],
}
const dialog = (name: string) => screen.findByRole('dialog', { name })
const button = (name: string | RegExp) => screen.findByRole('button', { name })

describe('saved prompts', () => {
    it('saves what is in the message box and inserts it again without sending', async () => {
        const prompts = memory()
        const setup = engine()
        await mount(setup, { prompts })
        await userEvent.type(await box(), 'Check the figures.')
        await userEvent.click(await button('Add'))
        await userEvent.click(await screen.findByRole('menuitem', { name: 'Save as a prompt…' }))
        const editor = within(await dialog('Save a prompt'))
        expect(editor.getByLabelText('Text')).toHaveValue('Check the figures.')
        await userEvent.clear(editor.getByLabelText('Name'))
        await userEvent.type(editor.getByLabelText('Name'), 'Figures')
        await userEvent.click(editor.getByRole('button', { name: 'Save' }))
        await waitFor(() =>
            expect(prompts.save).toHaveBeenLastCalledWith({
                prompts: [expect.objectContaining({ name: 'Figures', text: 'Check the figures.' })],
            })
        )

        await userEvent.clear(await box())
        await userEvent.click(within(sidebar()).getByRole('button', { name: /Saved prompts/ }))
        await userEvent.click(await button('Insert Figures'))
        await waitFor(async () => expect(await box()).toHaveValue('Check the figures.'))
        expect(await box()).toHaveFocus()
        expect(sent(setup, 'session/prompt')).toEqual([])
    })

    it('inserts one from the "+" menu, after what is already typed', async () => {
        const setup = engine()
        await mount(setup, { prompts: memory(saved) })
        await userEvent.type(await box(), 'First:')
        await userEvent.click(await button('Add'))
        await userEvent.click(
            await screen.findByRole('menuitem', { name: 'Insert a saved prompt…' })
        )
        await userEvent.click(await button('Insert Weekly report'))
        await waitFor(async () =>
            expect(await box()).toHaveValue('First:\n\nWrite the weekly report.')
        )
        expect(sent(setup, 'session/prompt')).toEqual([])
    })

    it('saves from a sent message', async () => {
        const prompts = memory()
        const setup = engine()
        await mount(setup, { prompts })
        await userEvent.type(await box(), 'Sum up the notes.{Enter}')
        await userEvent.click(await button('Save as a prompt'))
        const editor = within(await dialog('Save a prompt'))
        expect(editor.getByLabelText('Name')).toHaveValue('Sum up the notes.')
        await userEvent.click(editor.getByRole('button', { name: 'Save' }))
        await waitFor(() => expect(prompts.save).toHaveBeenCalled())
    })

    it('is offered after "/", above the engine’s own commands, and only fills the box', async () => {
        const setup = engine()
        listed(setup)
        const { store } = await mount(setup, { prompts: memory(saved) })
        await userEvent.type(await box(), '/week')
        const option = await screen.findByRole('option', { name: /Weekly report/ })
        expect(
            within(screen.getByRole('group', { name: 'Saved prompts' })).getByRole('option')
        ).toBe(option)
        await userEvent.clear(await box())
        await userEvent.type(await box(), '/')
        const first = screen.getAllByRole('option')[0]!
        expect(first).toHaveTextContent('Weekly report')
        await userEvent.clear(await box())
        await userEvent.type(await box(), '/week')
        await userEvent.keyboard('{Enter}')
        expect(await box()).toHaveValue('Write the weekly report.')
        expect(sent(setup, 'session/prompt')).toEqual([])
        expect(store.getSnapshot().activeId).toBeUndefined()
    })

    it('edits and deletes, asking first', async () => {
        const prompts = memory(saved)
        await mount(engine(), { prompts })
        await userEvent.click(
            await within(sidebar()).findByRole('button', { name: /Saved prompts/ })
        )
        await userEvent.click(await button('Edit Weekly report'))
        const editor = within(await dialog('Edit the prompt'))
        await userEvent.type(editor.getByLabelText('Text'), ' Keep it short.')
        await userEvent.click(editor.getByRole('button', { name: 'Save' }))
        await userEvent.click(await button('Delete Weekly report'))
        await userEvent.click(await button('Delete'))
        expect(await screen.findByText('No saved prompts yet.')).toBeInTheDocument()
        await waitFor(() => expect(prompts.save).toHaveBeenLastCalledWith({ prompts: [] }))
    })

    it('is not shown where the app keeps none', async () => {
        await mount(engine())
        await box()
        expect(within(sidebar()).queryByRole('button', { name: /Saved prompts/ })).toBeNull()
        await userEvent.click(await button('Add'))
        expect(screen.queryByRole('menuitem', { name: /prompt/ })).toBeNull()
        vi.restoreAllMocks()
    })
})
