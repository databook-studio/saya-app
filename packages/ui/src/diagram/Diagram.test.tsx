import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Printing } from '../export/printing'
import { findRanges } from '../transcript/find-text'
import { Markdown } from '../transcript/Markdown'
import { render as picture } from './engine/render'
import type { Theme } from './engine/svg'
import { closedFence } from './Fenced'
import { SavePicture } from './files'

vi.mock('./draw', () => ({
    draw: vi.fn(async (source: string, theme: Theme) => picture(source, theme)),
}))
const { draw } = await import('./draw')

const FLOW = '```mermaid\ngraph TD\n  Start --> Finish\n```'
const answer = (text: string) => <Markdown text={text} onOpenLink={() => undefined} />
const drawn = () => screen.findByRole('img', { name: 'Flowchart. Its code follows.' })

beforeEach(() => vi.mocked(draw).mockClear())

describe('a diagram in an answer', () => {
    it('is code while being written, and a picture once the block is closed', async () => {
        const view = render(answer('```mermaid\ngraph TD\n  Start --> Fin'))
        expect(screen.queryByRole('img')).toBeNull()
        expect(document.body.textContent).toContain('Start --> Fin')
        expect(draw).not.toHaveBeenCalled()
        view.rerender(answer(FLOW))
        const image = await drawn()
        expect(image.getAttribute('src')).toMatch(/^data:image\/svg\+xml;charset=utf-8,%3Csvg/)
        expect(document.querySelector('svg:not(.lucide)')).toBeNull()
    })

    it('keeps the code folded under it, where find reaches it', async () => {
        render(answer(FLOW))
        await drawn()
        const code = screen.getByText('Show code').closest('details')!
        expect(code.open).toBe(false)
        expect(code.textContent).toContain('Start --> Finish')
        const found = findRanges(document.body, 'finish')
        expect(found).toHaveLength(1)
        expect(code.contains(found[0]!.startContainer)).toBe(true)
        // The bar's words are not part of what was said.
        expect(findRanges(document.body, 'larger')).toHaveLength(0)
    })

    it('copies the code and saves the picture', async () => {
        const user = userEvent.setup()
        const save = vi.fn(async () => true)
        render(<SavePicture.Provider value={save}>{answer(FLOW)}</SavePicture.Provider>)
        await drawn()
        await user.click(screen.getByRole('button', { name: 'Copy code' }))
        expect(await navigator.clipboard.readText()).toBe('graph TD\n  Start --> Finish')
        await user.click(screen.getByRole('button', { name: 'Save SVG' }))
        await waitFor(() => expect(save).toHaveBeenCalled())
        const [name, bytes] = save.mock.calls[0] as unknown as [string, Uint8Array]
        expect(name).toBe('Diagram.svg')
        expect(new TextDecoder().decode(bytes)).toMatch(/^<svg /)
    })

    it('opens a larger view', async () => {
        render(answer(FLOW))
        await drawn()
        await userEvent.click(screen.getByRole('button', { name: 'Larger' }))
        expect(screen.getByRole('dialog', { name: 'Flowchart' })).toBeInTheDocument()
    })

    it.each([
        ['gantt\n  title x', 'SAYA does not draw this kind of diagram, so its code is shown.'],
        ['graph TD\n  A[', 'This diagram could not be drawn, so its code is shown.'],
    ])('shows the code and one sentence for %j', async (source, sentence) => {
        render(answer(`\`\`\`mermaid\n${source}\n\`\`\``))
        expect(await screen.findByText(sentence)).toBeInTheDocument()
        expect(document.querySelector('pre')?.textContent).toContain(source.split('\n')[0])
        expect(screen.queryByRole('img')).toBeNull()
    })

    it('leaves other code alone', () => {
        render(answer('```js\ngraph TD\n```'))
        expect(draw).not.toHaveBeenCalled()
    })

    it('is only the picture, in light colours, on paper', async () => {
        render(<Printing.Provider value={true}>{answer(FLOW)}</Printing.Provider>)
        await screen.findByRole('img', { name: 'Flowchart' })
        expect(screen.queryByText('Show code')).toBeNull()
        expect(vi.mocked(draw).mock.calls[0]![1]).toBe('light')
    })

    it('knows a closed fence from an open one', () => {
        for (const block of ['```mermaid\na\n```', '~~~~\na\n~~~~~', '```\na\n> ```'])
            expect(closedFence(block), block).toBe(true)
        for (const block of ['```mermaid', '```mermaid\na', '````\na\n```', '```\na\n```x'])
            expect(closedFence(block), block).toBe(false)
    })
})
