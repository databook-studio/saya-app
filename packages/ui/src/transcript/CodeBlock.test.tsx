import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CodeBlock, nodeText } from './CodeBlock'

const setClipboard = (value: unknown) =>
    Object.defineProperty(navigator, 'clipboard', { value, configurable: true })

afterEach(() => setClipboard(undefined))

describe('nodeText', () => {
    it('collects text through nested elements and ignores empty values', () => {
        expect(
            nodeText(
                <code>
                    a{1}
                    <b>b</b>
                    {null}
                    {false}
                    {[undefined, 'c']}
                </code>
            )
        ).toBe('a1bc')
        expect(nodeText(undefined)).toBe('')
        expect(nodeText({} as never)).toBe('')
    })
})

describe('CodeBlock', () => {
    it('copies the code without the trailing newline and says so', async () => {
        const writeText = vi.fn().mockResolvedValue(undefined)
        setClipboard({ writeText })
        render(
            <CodeBlock>
                <code>{'npm test\n'}</code>
            </CodeBlock>
        )
        await userEvent.click(screen.getByRole('button', { name: 'Copy' }))
        expect(writeText).toHaveBeenCalledWith('npm test')
        expect(await screen.findByRole('button', { name: 'Copied' })).toBeInTheDocument()
    })

    it('can be scrolled from the keyboard and does nothing without a clipboard', async () => {
        setClipboard(undefined)
        const { container } = render(
            <CodeBlock>
                <code>x</code>
            </CodeBlock>
        )
        expect(container.querySelector('pre')).toHaveAttribute('tabindex', '0')
        await userEvent.click(screen.getByRole('button', { name: 'Copy' }))
        expect(screen.getByRole('button', { name: 'Copy' })).toBeInTheDocument()
    })
})
