import { memo, useMemo, type ComponentProps } from 'react'
import ReactMarkdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { CodeBlock } from './CodeBlock'

/** Only https links are ever offered; everything else (javascript:, file:, data:) is dropped. */
export function safeHttpsUrl(url: string): string | null {
    try {
        return new URL(url).protocol === 'https:' ? url : null
    } catch {
        return null
    }
}

type Props = { text: string; onOpenLink: (url: string) => void }

/**
 * Model text is untrusted. react-markdown builds React elements (never an HTML string) and
 * raw HTML in the text is skipped. Links go through the confirmed external-open call, and
 * images are never loaded: the alt text and address are shown instead.
 */
export const Markdown = memo(function Markdown({ text, onOpenLink }: Props) {
    // Stable component identities: a new function per render would remount every link and
    // code block on each streamed chunk, losing focus and scroll position.
    const components = useMemo<Components>(
        () => ({
            a: ({ href, children }) => (
                <Link href={href} onOpen={onOpenLink}>
                    {children}
                </Link>
            ),
            img: Image,
            pre: ({ children }) => <CodeBlock>{children}</CodeBlock>,
            table: Table,
        }),
        [onOpenLink]
    )
    return (
        <div className="saya-md">
            <ReactMarkdown
                remarkPlugins={REMARK}
                skipHtml
                urlTransform={safeUrl}
                components={components}
            >
                {text}
            </ReactMarkdown>
        </div>
    )
})

const REMARK = [remarkGfm]
const safeUrl = (url: string): string => safeHttpsUrl(url) ?? ''

function Image({ alt, src }: ComponentProps<'img'>) {
    return (
        <span className="saya-md-image">
            Image{alt ? `: ${alt}` : ''}
            {typeof src === 'string' && src ? ` (${src})` : ''}
        </span>
    )
}

function Table({ children }: ComponentProps<'table'>) {
    return (
        <div className="saya-md-table">
            <table>{children}</table>
        </div>
    )
}

function Link(
    props: { href: string | undefined; onOpen: (url: string) => void } & ComponentProps<'span'>
) {
    const { href, onOpen, children } = props
    if (!href) return <span>{children}</span>
    return (
        <a
            href={href}
            title={href}
            rel="noreferrer noopener"
            onClick={event => {
                event.preventDefault()
                onOpen(href)
            }}
        >
            {children}
        </a>
    )
}
