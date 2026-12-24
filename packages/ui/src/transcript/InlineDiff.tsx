import { ChevronDown, ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { DiffView } from './DiffView'

type Props = {
    path: string
    oldText: string | null
    newText: string
    /** Opens the Changes pane on this file, for a diff that was cut. */
    onShowChange?: (path: string) => void
}

/** One file's diff under its tool call: open by default, folds away, long ones are cut. */
export function InlineDiff({ path, oldText, newText, onShowChange }: Props) {
    const [open, setOpen] = useState(true)
    const Chevron = open ? ChevronDown : ChevronRight
    return (
        <div className="saya-inline-diff">
            <button
                type="button"
                className="saya-inline-diff-toggle"
                aria-expanded={open}
                aria-label={`${open ? 'Hide' : 'Show'} changes to ${path}`}
                onClick={() => setOpen(value => !value)}
            >
                <Chevron size={12} aria-hidden="true" />
                <span className="saya-mono">{path}</span>
            </button>
            {open && (
                <DiffView
                    path={path}
                    oldText={oldText}
                    newText={newText}
                    onShowAll={onShowChange && (() => onShowChange(path))}
                />
            )}
        </div>
    )
}
