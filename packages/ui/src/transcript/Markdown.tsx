import { memo, useMemo, type ComponentProps } from 'react'
import ReactMarkdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Formula } from '../math/Formula'
import { remarkFormulas } from '../math/remark-formulas'
import { Fenced, SourceText } from '../diagram/Fenced'
import { TableBlock } from './TableBlock'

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
            pre: ({ node, children }) => <Fenced at={node?.position}>{children}</Fenced>,
            table: TableBlock,
            span: Span,
        }),
        [onOpenLink]
    )
    return (
        <div className="saya-md">
            <SourceText.Provider value={text}>
                <ReactMarkdown
                    remarkPlugins={REMARK}
                    skipHtml
                    urlTransform={safeUrl}
                    components={components}
                >
                    {text}
                </ReactMarkdown>
            </SourceText.Provider>
        </div>
    )
})

const REMARK = [remarkGfm, remarkFormulas]
const safeUrl = (url: string): string => safeHttpsUrl(url) ?? ''

/** The only spans with a formula's source are the ones made from the text above. */
function Span({ node: _, ...props }: ComponentProps<'span'> & { node?: unknown }) {
    const data = props as typeof props & Record<`data-${string}`, string | undefined>
    const tex = data['data-tex']
    if (tex === undefined) return <span {...props} />
    return <Formula tex={tex} source={data['data-source']!} display={!!data['data-display']} />
}

function Image({ alt, src }: ComponentProps<'img'>) {
    return (
        <span className="saya-md-image">
            Image{alt ? `: ${alt}` : ''}
            {typeof src === 'string' && src ? ` (${src})` : ''}
        </span>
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
