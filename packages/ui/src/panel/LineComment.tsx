import { useEffect, useRef, useState, type KeyboardEvent } from 'react'

type Props = {
    label: string
    onAdd: (comment: string) => void
    onCancel: () => void
}

/** A small form under a diff line: the comment goes to the composer, nothing is sent. */
export function LineComment({ label, onAdd, onCancel }: Props) {
    const [text, setText] = useState('')
    const area = useRef<HTMLTextAreaElement>(null)
    // The form opens because the user asked for it, so typing can start at once.
    useEffect(() => area.current?.focus(), [])
    const ready = text.trim().length > 0
    const onKeyDown = (event: KeyboardEvent) => {
        if (event.key === 'Escape') {
            event.stopPropagation()
            onCancel()
        } else if (event.key === 'Enter' && (event.metaKey || event.ctrlKey) && ready) {
            onAdd(text)
        }
    }
    return (
        <div className="saya-line-comment">
            <textarea
                className="saya-input"
                aria-label={label}
                rows={2}
                ref={area}
                value={text}
                onChange={event => setText(event.target.value)}
                onKeyDown={onKeyDown}
            />
            <div className="saya-line-comment-actions">
                <button type="button" className="saya-btn" onClick={onCancel}>
                    Cancel
                </button>
                <button
                    type="button"
                    className="saya-btn"
                    data-variant="primary"
                    disabled={!ready}
                    onClick={() => onAdd(text)}
                >
                    Add comment
                </button>
            </div>
        </div>
    )
}
