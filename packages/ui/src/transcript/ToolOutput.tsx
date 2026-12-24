import { useState } from 'react'
import { bound } from '../utils/format'

const PREVIEW_LINES = 4
const MAX_CHARS = 64 * 1024

/** Tool output, collapsed to a short preview by default and bounded when expanded. */
export function ToolOutput({ text, label }: { text: string; label: string }) {
    const [open, setOpen] = useState(false)
    const lines = text.split('\n')
    const needsToggle = lines.length > PREVIEW_LINES
    const preview = lines.slice(0, PREVIEW_LINES).join('\n')
    const shown = bound(open || !needsToggle ? text : preview, MAX_CHARS)
    return (
        <div className="saya-tool-output">
            {/* A scrollable block must be reachable by keyboard, so it takes focus. */}
            {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
            <pre className="saya-code" aria-label={label} tabIndex={0}>
                {shown.text}
            </pre>
            {shown.cut && (
                <p className="saya-empty">Output is cut here. The engine has the rest.</p>
            )}
            {needsToggle && (
                <button
                    type="button"
                    className="saya-btn"
                    data-variant="ghost"
                    aria-expanded={open}
                    onClick={() => setOpen(value => !value)}
                >
                    {open ? 'Show less' : `Show more (${lines.length - PREVIEW_LINES} more lines)`}
                </button>
            )}
        </div>
    )
}
