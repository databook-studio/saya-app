import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { Markdown } from './Markdown'
import { SaveTable } from './save-table'

const TABLE = '| item | price |\n| - | - |\n| **tea**, loose | -5 |\n| [a](https://e.com) | =1+1 |'

const show = (save: ((name: string, text: string) => Promise<boolean>) | undefined) =>
    render(
        <SaveTable.Provider value={save}>
            <Markdown text={TABLE} onOpenLink={() => undefined} />
        </SaveTable.Provider>
    )

const button = () => screen.queryByRole('button', { name: 'Save as CSV' })

describe('a table in an answer', () => {
    it('has no save button when the host cannot save', () => {
        show(undefined)
        expect(button()).toBeNull()
    })

    it('saves the words of its cells as CSV', async () => {
        const save = vi.fn(async () => true)
        show(save)
        await userEvent.click(button()!)
        expect(save).toHaveBeenCalledWith(
            'Table.csv',
            '\uFEFFitem,price\r\n"tea, loose",-5\r\na,\'=1+1\r\n'
        )
        expect(screen.queryByRole('alert')).toBeNull()
    })

    it('saves a formula as it was written', async () => {
        const save = vi.fn(async (_name: string, _text: string) => true)
        const view = render(
            <SaveTable.Provider value={save}>
                <Markdown text={'| f |\n| - |\n| $x^2$ |'} onOpenLink={() => undefined} />
            </SaveTable.Provider>
        )
        await waitFor(() => expect(view.container.querySelector('.katex')).not.toBeNull())
        await userEvent.click(button()!)
        expect(save.mock.calls[0]![1]).toBe('\uFEFFf\r\n$x^2$\r\n')
    })

    it('says so when the file could not be saved', async () => {
        show(async () => Promise.reject(new Error('no')))
        await userEvent.click(button()!)
        expect(await screen.findByRole('alert')).toHaveTextContent('Could not save the table.')
    })
})
