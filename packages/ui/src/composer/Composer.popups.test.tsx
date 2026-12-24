import type { AvailableCommand } from '@saya/acp-client'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { Composer } from './Composer'

const COMMANDS: AvailableCommand[] = [
    { name: 'help', description: 'The command list' },
    { name: 'model', description: 'Switch model', inputHint: 'model name' },
]
const FILES = ['README.md', 'src/app.ts', 'src/util.ts']

type Extra = Partial<React.ComponentProps<typeof Composer>>

function Harness({ initial = '', ...extra }: Extra & { initial?: string }) {
    const [value, setValue] = useState(initial)
    return (
        <Composer
            value={value}
            onChange={setValue}
            onSend={() => undefined}
            onStop={() => undefined}
            turn="idle"
            commands={COMMANDS}
            {...extra}
        />
    )
}

const box = () => screen.getByRole('combobox', { name: 'Message' })
const search = (paths = FILES) =>
    vi.fn((query: string) =>
        Promise.resolve(paths.filter(p => p.toLowerCase().includes(query.toLowerCase())))
    )

describe('Composer: @ mentions', () => {
    it('lists matching files after @ and announces the active one', async () => {
        const searchFiles = search()
        render(<Harness searchFiles={searchFiles} />)
        await userEvent.type(box(), 'see @sr')
        const list = await screen.findByRole('listbox', { name: 'Files' })
        expect(searchFiles).toHaveBeenLastCalledWith('sr', 50)
        expect(screen.getAllByRole('option').map(o => o.textContent)).toEqual([
            'src/app.ts',
            'src/util.ts',
        ])
        expect(box()).toHaveAttribute('aria-controls', list.id)
        expect(box()).toHaveAttribute('aria-activedescendant', `${list.id}-0`)
        await userEvent.keyboard('{ArrowDown}')
        expect(box()).toHaveAttribute('aria-activedescendant', `${list.id}-1`)
    })

    it('Enter picks the active file: the @word leaves the text and the caller gets the path', async () => {
        const onMention = vi.fn()
        render(<Harness searchFiles={search()} onMention={onMention} />)
        await userEvent.type(box(), 'see @sr')
        await screen.findByRole('listbox')
        await userEvent.keyboard('{ArrowDown}{Enter}')
        expect(onMention).toHaveBeenCalledWith('src/util.ts')
        expect(box()).toHaveValue('see ')
        expect(screen.queryByRole('listbox')).toBeNull()
    })

    it('Tab picks too, a click picks, and Escape closes the list without picking', async () => {
        const onMention = vi.fn()
        render(<Harness searchFiles={search()} onMention={onMention} />)
        await userEvent.type(box(), '@')
        await screen.findByRole('listbox')
        await userEvent.keyboard('{Escape}')
        expect(screen.queryByRole('listbox')).toBeNull()
        expect(onMention).not.toHaveBeenCalled()
        await userEvent.type(box(), 'r')
        await userEvent.keyboard('{Tab}')
        expect(onMention).toHaveBeenCalledWith('README.md')
        await userEvent.type(box(), '@ut')
        fireEvent.mouseDown(await screen.findByRole('option', { name: /util/ }))
        expect(onMention).toHaveBeenLastCalledWith('src/util.ts')
    })

    it('shows at most 50 paths', async () => {
        const many = Array.from({ length: 80 }, (_, i) => `f${i}.ts`)
        render(<Harness searchFiles={() => Promise.resolve(many)} />)
        await userEvent.type(box(), '@')
        await screen.findByRole('listbox')
        expect(screen.getAllByRole('option')).toHaveLength(50)
    })

    it('has no popup without a host search, when nothing matches, or when the search fails', async () => {
        const { rerender } = render(<Harness />)
        await userEvent.type(box(), '@s')
        expect(screen.queryByRole('listbox')).toBeNull()
        rerender(<Harness searchFiles={() => Promise.reject(new Error('no'))} />)
        await userEvent.type(box(), 'r')
        await waitFor(() => expect(screen.queryByRole('listbox')).toBeNull())
    })

    it('ignores an answer for an older query', async () => {
        let first: (paths: string[]) => void = () => undefined
        const searchFiles = vi
            .fn()
            .mockImplementationOnce(() => new Promise<string[]>(r => (first = r)))
            .mockResolvedValue(['new.ts'])
        render(<Harness searchFiles={searchFiles} />)
        await userEvent.type(box(), '@a')
        await screen.findByRole('option', { name: 'new.ts' })
        first(['stale.ts'])
        await Promise.resolve()
        expect(screen.queryByRole('option', { name: 'stale.ts' })).toBeNull()
    })
})

describe('Composer: slash palette', () => {
    it('shows the commands with descriptions, filters as you type, inserts name and space', async () => {
        render(<Harness />)
        await userEvent.type(box(), '/')
        expect(screen.getAllByRole('option')).toHaveLength(2)
        await userEvent.type(box(), 'mo')
        expect(screen.getAllByRole('option')).toHaveLength(1)
        expect(screen.getByRole('option')).toHaveTextContent('Switch model')
        await userEvent.keyboard('{Enter}')
        expect(box()).toHaveValue('/model ')
        expect(box()).toHaveAttribute('placeholder', 'model name')
    })

    it('does not open the slash palette for @ text or mid-sentence slashes', async () => {
        render(<Harness searchFiles={search()} />)
        await userEvent.type(box(), 'a /he')
        expect(screen.queryByRole('listbox')).toBeNull()
    })
})

describe('Composer: prompt history', () => {
    const prompts = ['one', 'two']

    it('arrows walk the earlier prompts from an empty composer and back to empty', async () => {
        render(<Harness history={prompts} />)
        box().focus()
        await userEvent.keyboard('{ArrowUp}')
        expect(box()).toHaveValue('two')
        await userEvent.keyboard('{ArrowUp}')
        expect(box()).toHaveValue('one')
        await userEvent.keyboard('{ArrowDown}{ArrowDown}')
        expect(box()).toHaveValue('')
    })

    it('leaves a draft in progress alone and restarts after the user clears it', async () => {
        render(<Harness history={prompts} initial="draft" />)
        box().focus()
        await userEvent.keyboard('{ArrowUp}')
        expect(box()).toHaveValue('draft')
        await userEvent.clear(box())
        await userEvent.keyboard('{ArrowUp}')
        expect(box()).toHaveValue('two')
        await userEvent.clear(box())
        await userEvent.keyboard('{ArrowUp}')
        expect(box()).toHaveValue('two')
    })
})

describe('Composer: files', () => {
    const png = new File(['x'], 'a.png', { type: 'image/png' })
    const text = new File(['x'], 'a.txt', { type: 'text/plain' })

    it('takes files pasted or dropped, and leaves a plain paste alone', () => {
        const onFiles = vi.fn()
        render(<Harness onFiles={onFiles} />)
        fireEvent.paste(box(), { clipboardData: { files: [png, text] } })
        expect(onFiles).toHaveBeenLastCalledWith([png, text])
        fireEvent.drop(box(), { dataTransfer: { files: [text] } })
        expect(onFiles).toHaveBeenCalledTimes(2)
        fireEvent.dragOver(box(), { dataTransfer: { files: [png] } })
        fireEvent.drop(box(), { dataTransfer: { files: [png] } })
        expect(onFiles).toHaveBeenCalledTimes(3)
        expect(fireEvent.paste(box(), { clipboardData: { files: [] } })).toBe(true)
    })

    it('leaves pastes and drops alone without a handler', () => {
        render(<Harness />)
        expect(fireEvent.paste(box(), { clipboardData: { files: [png] } })).toBe(true)
        expect(fireEvent.drop(box(), { dataTransfer: { files: [png] } })).toBe(true)
    })
})
