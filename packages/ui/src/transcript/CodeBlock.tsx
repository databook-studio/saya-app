import { Check, Copy } from 'lucide-react'
import { useContext, type ReactNode } from 'react'
import { Printing } from '../export/printing'
import { Segments } from './Segments'
import { useCopy } from './useCopy'
import { useHighlighted } from './useHighlighted'

/** The plain text inside rendered children, for copying. */
export function nodeText(node: ReactNode): string {
    if (node === null || node === undefined || typeof node === 'boolean') return ''
    if (typeof node === 'string' || typeof node === 'number') return String(node)
    if (Array.isArray(node)) return node.map(nodeText).join('')
    if (typeof node === 'object' && 'props' in node) {
        return nodeText((node.props as { children?: ReactNode }).children)
    }
    return ''
}

/** The language a fence named, as react-markdown marks it on the code element. */
function languageOf(node: ReactNode): string | undefined {
    const child = Array.isArray(node) ? node[0] : node
    if (!child || typeof child !== 'object' || !('props' in child)) return undefined
    const name = (child.props as { className?: unknown }).className
    return /(?:^|\s)language-([\w+#.-]{1,20})/.exec(typeof name === 'string' ? name : '')?.[1]
}

/** A fenced code block: its language and the Copy button, then the scrollable code. */
export function CodeBlock({ children }: { children: ReactNode }) {
    const { copied, copy } = useCopy(() => nodeText(children).replace(/\n$/, ''))
    const Icon = copied ? Check : Copy
    const language = languageOf(children)
    const printing = useContext(Printing)
    const segments = useHighlighted(nodeText(children), language?.toLowerCase())
    return (
        <div className="saya-codeblock">
            <div className="saya-codeblock-head">
                {language && <span className="saya-codeblock-lang">{language}</span>}
                {!printing && (
                    <button type="button" className="saya-btn saya-copy" onClick={copy}>
                        <Icon size={12} aria-hidden="true" />
                        {copied ? 'Copied' : 'Copy'}
                    </button>
                )}
            </div>
            {/* A scrollable block must be reachable by keyboard, so it takes focus. */}
            {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
            <pre className="saya-code" tabIndex={0}>
                {language ? (
                    <code className={`language-${language}`}>
                        <Segments segments={segments} />
                    </code>
                ) : (
                    children
                )}
            </pre>
        </div>
    )
}
