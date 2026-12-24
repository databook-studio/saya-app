import { createContext, useContext, type ReactNode } from 'react'
import { CodeBlock, nodeText } from '../transcript/CodeBlock'
import { Diagram } from './Diagram'

/** The Markdown being shown, to tell a finished block from one still being written. */
export const SourceText = createContext('')

export interface At {
    start: { offset?: number | undefined }
    end: { offset?: number | undefined }
}

/** Whether the fence that starts `block` is also closed at its end. */
export function closedFence(block: string): boolean {
    const fence = /^(`{3,}|~{3,})/.exec(block)?.[1]
    if (!fence) return false
    const last = block
        .slice(block.lastIndexOf('\n') + 1)
        .replace(/^[\s>]+/, '')
        .trimEnd()
    return last.startsWith(fence) && last === fence[0]!.repeat(last.length) && block.includes('\n')
}

function isMermaid(children: ReactNode): boolean {
    const child = Array.isArray(children) ? children[0] : children
    if (!child || typeof child !== 'object' || !('props' in child)) return false
    const name = (child.props as { className?: unknown }).className
    return typeof name === 'string' && /(^|\s)language-mermaid(\s|$)/i.test(name)
}

function Mermaid({ at, children }: { at: At | undefined; children: ReactNode }) {
    const text = useContext(SourceText)
    const block = text.slice(at?.start.offset ?? 0, at?.end.offset ?? 0)
    return (
        <Diagram source={nodeText(children).replace(/\n$/, '')} closed={closedFence(block)}>
            <CodeBlock>{children}</CodeBlock>
        </Diagram>
    )
}

/** A fenced block: a diagram where it names one, else code. */
export function Fenced({ at, children }: { at: At | undefined; children: ReactNode }) {
    if (!isMermaid(children)) return <CodeBlock>{children}</CodeBlock>
    return <Mermaid at={at}>{children}</Mermaid>
}
