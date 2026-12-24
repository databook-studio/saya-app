import { Undo2 } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { IconButton } from '../primitives'
import type { GitChange } from './host-types'

export const STATUS_WORD: Record<string, string> = {
    M: 'Modified',
    A: 'Added',
    D: 'Deleted',
    U: 'Untracked',
    T: 'Type changed',
    C: 'Conflict',
}

type Props = {
    change: GitChange
    selected: boolean
    /** Present when the host can stage: adds the checkbox. */
    onToggle: (() => void) | undefined
    /** Present when the host can discard; shown for tracked files only. */
    onDiscard: (() => void) | undefined
    busy: boolean
    onSelect: () => void
}

/** One changed file: a stage checkbox, its status and counts, and a discard button. */
export function GitChangeRow({ change, selected, onToggle, onDiscard, busy, onSelect }: Props) {
    const box = useRef<HTMLInputElement>(null)
    const partial = change.staged === true && change.unstaged === true
    useEffect(() => {
        if (box.current) box.current.indeterminate = partial
    }, [partial])
    const word = STATUS_WORD[change.status] ?? change.status
    return (
        <div className="saya-git-row">
            {onToggle && (
                <input
                    ref={box}
                    type="checkbox"
                    aria-label={`Stage ${change.path}`}
                    checked={change.staged === true}
                    disabled={busy}
                    onChange={onToggle}
                />
            )}
            <button
                type="button"
                className="saya-tree-row"
                aria-pressed={selected}
                onClick={onSelect}
            >
                <span className="saya-badge" title={word} aria-label={word}>
                    {change.status}
                </span>
                <span className="saya-mono saya-tree-name">{change.path}</span>
                {change.added !== null && (
                    <span className="saya-badge" data-tone="success">{`+${change.added}`}</span>
                )}
                {change.removed !== null && (
                    <span className="saya-badge" data-tone="error">{`-${change.removed}`}</span>
                )}
            </button>
            {onDiscard && change.status !== 'U' && change.status !== 'C' && (
                <IconButton
                    label={`Discard changes to ${change.path}`}
                    icon={Undo2}
                    size={14}
                    disabled={busy}
                    onClick={onDiscard}
                />
            )}
        </div>
    )
}
