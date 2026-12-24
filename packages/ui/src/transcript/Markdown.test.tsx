import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { Markdown, safeHttpsUrl } from './Markdown'

const show = (text: string, onOpenLink = vi.fn()) => {
    const view = render(<Markdown text={text} onOpenLink={onOpenLink} />)
    return { ...view, onOpenLink }
}

describe('Markdown', () => {
    it('renders common markdown', () => {
        show('# Title\n\nSome **bold** and `code`.\n\n- one\n- two')
        expect(screen.getByRole('heading', { name: 'Title' })).toBeInTheDocument()
        expect(screen.getByText('bold').tagName).toBe('STRONG')
        expect(screen.getAllByRole('listitem')).toHaveLength(2)
    })

    it('renders a table inside its own scrolling block', () => {
        const { container } = show('| a | b |\n| - | - |\n| 1 | 2 |')
        expect(screen.getByRole('table')).toBeInTheDocument()
        expect(container.querySelector('.saya-md-table')).toContainElement(
            screen.getByRole('table')
        )
    })

    it('shows code blocks as text that can be scrolled by keyboard', () => {
        const { container } = show('```js\nconst a = 1\n```')
        const pre = container.querySelector('pre')!
        expect(pre).toHaveTextContent('const a = 1')
        expect(pre).toHaveAttribute('tabindex', '0')
    })

    it('never renders raw HTML from model text', () => {
        const { container } = show('<script>alert(1)</script><img src=x onerror=alert(1)><b>hi</b>')
        expect(container.querySelector('script')).toBeNull()
        expect(container.querySelector('img')).toBeNull()
        expect(container.querySelector('[onerror]')).toBeNull()
        expect(container.querySelector('b')).toBeNull()
    })

    it('does not load markdown images, and shows what they point to', () => {
        const { container } = show('![a cat](https://example.com/cat.png)')
        expect(container.querySelector('img')).toBeNull()
        expect(container).toHaveTextContent('Image: a cat (https://example.com/cat.png)')
    })

    it('hands an https link to the host callback instead of navigating', async () => {
        const { onOpenLink } = show('See [the docs](https://example.com/docs).')
        const link = screen.getByRole('link', { name: 'the docs' })
        expect(link).toHaveAttribute('title', 'https://example.com/docs')
        await userEvent.click(link)
        expect(onOpenLink).toHaveBeenCalledWith('https://example.com/docs')
    })

    it.each([
        'javascript:alert(1)',
        'http://example.com',
        'file:///etc/passwd',
        'data:text/html,hi',
    ])('drops the link target %s', target => {
        const { container } = show(`[x](${target})`)
        expect(container.querySelector('a')).toBeNull()
        expect(container).toHaveTextContent('x')
    })

    it('survives an unfinished code fence while streaming', () => {
        const { container } = show('Here:\n\n```py\nprint(1')
        expect(container.querySelector('pre')).toHaveTextContent('print(1')
    })
})

describe('Markdown while streaming', () => {
    it('keeps links and code blocks mounted as text grows, so focus and scroll survive', () => {
        const onOpen = vi.fn()
        const { rerender, container } = render(
            <Markdown text={'[docs](https://example.com)\n\n```\nline'} onOpenLink={onOpen} />
        )
        const link = screen.getByRole('link')
        const pre = container.querySelector('pre')
        rerender(
            <Markdown text={'[docs](https://example.com)\n\n```\nline\nmore'} onOpenLink={onOpen} />
        )
        expect(screen.getByRole('link')).toBe(link)
        expect(container.querySelector('pre')).toBe(pre)
    })
})

describe('safeHttpsUrl', () => {
    it('accepts https only', () => {
        expect(safeHttpsUrl('https://a.example/x')).toBe('https://a.example/x')
        expect(safeHttpsUrl('http://a.example')).toBeNull()
        expect(safeHttpsUrl('not a url')).toBeNull()
    })
})
