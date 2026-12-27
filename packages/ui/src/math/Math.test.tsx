import { render, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Markdown } from '../transcript/Markdown'

const show = (text: string) => render(<Markdown text={text} onOpenLink={() => undefined} />)
const drawn = (root: HTMLElement) => root.querySelectorAll('.saya-math .katex')

describe('formulas in an answer', () => {
    it('are drawn, inline and on their own line', async () => {
        const { container } = show('Here $a_1 * b_2 * c$ and\n\n$$\n- x\n= y\n$$')
        await waitFor(() => expect(drawn(container)).toHaveLength(2))
        expect(container.querySelector('.katex-display')).not.toBeNull()
        expect(container.querySelector('em, li, h1, h2')).toBeNull()
    })

    it('are not looked for in code or addresses, and prices stay prices', async () => {
        const text =
            '`$x$`\n\n```\n$y$\n```\n\n    $z$\n\nhttps://e.com/?a=$q$ costs $5 and $10\n\n$w$'
        const { container } = show(text)
        await waitFor(() => expect(drawn(container)).toHaveLength(1))
        for (const kept of ['$x$', '$y$', '$z$', '$q$', '$5 and $10'])
            expect(container).toHaveTextContent(kept)
    })

    it('can sit in a table, a list and a quote', async () => {
        const { container } = show('| f |\n| - |\n| $x$ |\n\n- $y$\n\n> $$\n> z\n> $$')
        await waitFor(() => expect(drawn(container)).toHaveLength(3))
        expect(container.querySelector('blockquote')?.textContent).not.toContain('>')
    })

    it.each([
        '$\\href{https://e.com}{x}$',
        '$\\url{https://e.com}$',
        '$\\includegraphics{https://e.com/a.png}$',
        '$\\htmlData{a=1}{x}$',
    ])('load and link nothing for %s', async text => {
        const { container } = show(text)
        await waitFor(() => expect(drawn(container)).toHaveLength(1))
        expect(container.querySelector('a, img, [data-a], [href], [src]')).toBeNull()
    })

    it('show their source when they cannot be drawn, a runaway macro included', async () => {
        const { container } = show('$\\def\\a{\\a\\a}\\a$ and $\\nope{$')
        await waitFor(() => expect(container.querySelectorAll('.saya-math code')).toHaveLength(2))
        expect(container).toHaveTextContent('$\\nope{$')
    })

    it('cannot be faked with the characters used to mark their places', () => {
        const { container } = show('a \uE0000\uE001 b')
        expect(container.querySelector('.saya-math')).toBeNull()
    })
})
