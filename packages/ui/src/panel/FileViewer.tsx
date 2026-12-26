import { documentKind } from '../composer/document-kind'
import { openable } from '../utils/openable'
import { revealLabel } from '../utils/platform'
import { Copy, ExternalLink, FolderSearch } from 'lucide-react'
import { IconButton } from '../primitives'
import { Segments, splitLines } from '../transcript/Segments'
import { useHighlighted } from '../transcript/useHighlighted'
import type { FileContent } from './host-types'
import { UnshownFile } from './UnshownFile'
import { useLoad } from './useLoad'

type Props = {
    path: string
    /** Absolute path, for copy, reveal and open. */
    absolute: string
    read: () => Promise<FileContent>
    /** A new number reads the file again. */
    refresh?: number | undefined
    onReveal?: (absolute: string) => void
    onOpenInEditor?: (absolute: string) => void
}

const kib = (n: number) => `${Math.max(1, Math.round(n / 1024))} KiB`

/** A read-only view of one file: line numbers, monospace, colours by its extension. */
export function FileViewer({ path, absolute, read, refresh, onReveal, onOpenInEditor }: Props) {
    const content = useLoad(read, path, refresh)
    return (
        <section className="saya-viewer" aria-label={`File ${path}`}>
            <div className="saya-file-head">
                <span className="saya-mono">{path}</span>
                <IconButton
                    label="Copy path"
                    icon={Copy}
                    size={14}
                    onClick={() => void navigator.clipboard?.writeText(absolute)}
                />
                {onOpenInEditor && openable(absolute) && (
                    <IconButton
                        label="Open in editor"
                        icon={ExternalLink}
                        size={14}
                        onClick={() => onOpenInEditor(absolute)}
                    />
                )}
                {onReveal && (
                    <IconButton
                        label={revealLabel()}
                        icon={FolderSearch}
                        size={14}
                        onClick={() => onReveal(absolute)}
                    />
                )}
            </div>
            {content.state === 'loading' && <p className="saya-empty">Loading…</p>}
            {content.state === 'error' && <p className="saya-empty">{content.message}</p>}
            {content.state === 'ready' && (
                <Body
                    content={content.data}
                    path={path}
                    onOpen={
                        onOpenInEditor && openable(absolute)
                            ? () => onOpenInEditor(absolute)
                            : undefined
                    }
                />
            )}
        </section>
    )
}

type BodyProps = { content: FileContent; path: string; onOpen: (() => void) | undefined }

function Body({ content, path, onOpen }: BodyProps) {
    // A PDF can be all letters and still not be text to read.
    if (content.kind === 'binary' || documentKind(path))
        return <UnshownFile path={path} size={content.size} onOpen={onOpen} />
    if (content.kind === 'too_large') {
        return (
            <p className="saya-empty">{`This file is ${kib(content.size)}; files over 1 MiB are not previewed.`}</p>
        )
    }
    return <TextBody text={content.text} path={path} />
}

/** The highlighter knows most extensions by name (rs, py, tsx, yml and so on). */
const extension = (path: string) => /\.([\w+-]+)$/.exec(path)?.[1]?.toLowerCase()

function TextBody({ text, path }: { text: string; path: string }) {
    const lines = splitLines(useHighlighted(text.replace(/\n$/, ''), extension(path)))
    return (
        <pre className="saya-code-view" aria-label="File contents">
            {lines.map((line, i) => (
                <div key={i} className="saya-code-line">
                    <span className="saya-code-no" aria-hidden="true">
                        {i + 1}
                    </span>
                    <span>{line.length ? <Segments segments={line} /> : ' '}</span>
                </div>
            ))}
        </pre>
    )
}
