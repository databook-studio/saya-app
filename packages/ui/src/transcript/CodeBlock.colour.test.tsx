import { render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { FileViewer } from '../panel/FileViewer'
import * as engine from './highlight'
import { Markdown } from './Markdown'

const fence = (code: string, lang = 'ts') => `\`\`\`${lang}\n${code}\n\`\`\``
// One callback for the whole run, as the app has: a new one would remount every block.
const openLink = vi.fn()
const md = (text: string) => <Markdown text={text} onOpenLink={openLink} />
const keywords = (root: Element) =>
    Array.from(root.querySelectorAll('.hljs-keyword'), e => e.textContent)

describe('code colours', () => {
    it('names the language and colours it once the highlighter has loaded', async () => {
        const { container } = render(md(fence('const answer = 42')))
        expect(screen.getByText('ts')).toBeInTheDocument()
        await waitFor(() => expect(keywords(container)).toEqual(['const']))
        expect(container.querySelector('pre')).toHaveTextContent('const answer = 42')
    })

    it('keeps markup in the code as text', async () => {
        const { container } = render(md(fence('const x = "<img src=x onerror=alert(1)>"')))
        await waitFor(() => expect(keywords(container)).toEqual(['const']))
        expect(container.querySelector('img')).toBeNull()
        expect(container.querySelector('pre')).toHaveTextContent('<img src=x onerror=alert(1)>')
    })

    it('leaves unknown languages, unlabelled blocks and very large blocks uncoloured', async () => {
        const spy = vi.spyOn(engine, 'highlight')
        const big = 'const a = 1\n'.repeat(5000)
        const { container } = render(
            md([fence('const a', 'nonsense'), fence('const b', ''), fence(big)].join('\n\n'))
        )
        await new Promise(resolve => setTimeout(resolve, 400))
        expect(keywords(container)).toEqual([])
        expect(spy.mock.calls.filter(([code]) => code.length > 50_000)).toEqual([])
        expect(screen.getByText('nonsense')).toBeInTheDocument()
        spy.mockRestore()
    })

    it('does not colour a block again on every streamed chunk', async () => {
        const spy = vi.spyOn(engine, 'highlight')
        const { container, rerender } = render(md(fence('const a = 1')))
        await waitFor(() => expect(keywords(container)).toEqual(['const']))
        spy.mockClear()
        let code = 'const a = 1'
        for (let i = 0; i < 20; i++) {
            code += `\nlet b${i} = 2`
            rerender(md(fence(code)))
            // What was coloured stays coloured while the new text waits.
            expect(keywords(container)).toContain('const')
            expect(container.querySelector('pre')).toHaveTextContent(`let b${i} = 2`)
        }
        expect(spy).not.toHaveBeenCalled()
        await waitFor(() => expect(keywords(container)).toHaveLength(21))
        expect(spy).toHaveBeenCalledTimes(1)
        spy.mockRestore()
    })

    it('colours a file by its extension, one row per line', async () => {
        const text = '/* first\n   second */\nconst a = 1\n'
        const { container } = render(
            <FileViewer
                path="src/a.ts"
                absolute="/w/src/a.ts"
                read={async () => ({ kind: 'text', text, size: text.length })}
            />
        )
        await waitFor(() => expect(keywords(container)).toEqual(['const']))
        const lines = container.querySelectorAll('.saya-code-line')
        expect(lines).toHaveLength(3)
        expect(lines[1]!.querySelector('.hljs-comment')).toHaveTextContent('second */')
    })
})
