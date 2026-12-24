import { MessageSquarePlus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { LineComment } from './LineComment'
import { commentText, numberPatch, type PatchLine } from './patch-lines'

type Props = {
    path: string
    text: string
    truncated: boolean
    /** Present: hovering a line offers "Comment"; the finished text goes to the composer. */
    onComment?: (text: string) => void
}

const lineLabel = (line: PatchLine) =>
    line.kind === 'del' ? `removed line ${line.oldNo}` : `line ${line.newNo}`

/** A unified diff as text lines. The +/- is part of the text, so colour is never the only cue. */
export function PatchView({ path, text, truncated, onComment }: Props) {
    const lines = useMemo(() => numberPatch(text), [text])
    const [open, setOpen] = useState<number | null>(null)
    if (text.trim() === '') return <p className="saya-empty">No textual changes.</p>
    return (
        <>
            <div
                className="saya-code-view saya-patch"
                role="group"
                aria-label="Diff"
                data-commentable={onComment ? 'true' : undefined}
            >
                {lines.map((line, i) => {
                    const numbered = line.oldNo !== undefined || line.newNo !== undefined
                    return (
                        <div key={i}>
                            <div className="saya-patch-line" data-kind={line.kind}>
                                {onComment && numbered && (
                                    <button
                                        type="button"
                                        className="saya-patch-comment"
                                        aria-label={`Comment on ${lineLabel(line)}`}
                                        onClick={() => setOpen(i)}
                                    >
                                        <MessageSquarePlus size={12} aria-hidden="true" />
                                    </button>
                                )}
                                {line.text || ' '}
                            </div>
                            {onComment && open === i && (
                                <LineComment
                                    label={`Comment on ${lineLabel(line)}`}
                                    onCancel={() => setOpen(null)}
                                    onAdd={comment => {
                                        onComment(commentText(path, line, comment))
                                        setOpen(null)
                                    }}
                                />
                            )}
                        </div>
                    )
                })}
            </div>
            {truncated && <p className="saya-empty">The diff is longer than the preview limit.</p>}
        </>
    )
}
