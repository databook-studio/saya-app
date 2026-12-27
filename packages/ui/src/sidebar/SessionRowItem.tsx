import { Ellipsis, GitBranch } from 'lucide-react'
import { useContext, useRef, useState } from 'react'
import { IconButton, Menu, type MenuItem } from '../primitives'
import type { ChatRow } from '../state/sidebar-model'
import { baseName, relativeTime } from '../utils/format'
import { Snippet, SnippetContext } from './Snippet'
import { StatusBadge } from './StatusBadge'
import type { RowActions } from './types'

type Props = {
    row: ChatRow
    active: boolean
    disabled: boolean
    canClose: boolean
    /** Shows the chat's folder, for lists that mix folders. */
    showFolder: boolean
    actions: RowActions
}

/** One chat: a status mark, a single ellipsised line, and a menu on hover or focus. */
export function SessionRowItem({ row, active, disabled, canClose, showFolder, actions }: Props) {
    const [editing, setEditing] = useState(false)
    const id = row.sessionId
    const found = useContext(SnippetContext)
    const snippet = found?.of(id)
    const items: MenuItem[] = [
        // The menu returns focus to its button when it closes; start editing after that.
        {
            label: 'Rename',
            takesFocus: true,
            onSelect: () => setTimeout(() => setEditing(true), 0),
        },
        row.archived
            ? { label: 'Unarchive', onSelect: () => actions.onArchive(id, false) }
            : { label: 'Archive', onSelect: () => actions.onArchive(id, true) },
        ...(row.archived
            ? []
            : [
                  {
                      label: row.pinned ? 'Unpin' : 'Pin to top',
                      onSelect: () => actions.onPin(id, !row.pinned),
                  },
              ]),
        ...(actions.onExport
            ? [{ label: 'Export as Markdown…', onSelect: () => actions.onExport?.(id) }]
            : []),
        ...(actions.onPrint
            ? [
                  {
                      label: 'Save as PDF…',
                      note: 'Messages, code, tables, recent pictures you sent. Steps as one line.',
                      onSelect: () => actions.onPrint?.(id),
                  },
              ]
            : []),
        { label: 'Copy chat id', onSelect: () => void navigator.clipboard?.writeText(id) },
        ...(row.branch && actions.onRemoveWorktree
            ? [
                  {
                      label: 'Remove worktree…',
                      hint: 'Deletes the chat’s separate copy of the repository and its branch.',
                      onSelect: () => actions.onRemoveWorktree?.(id),
                  },
              ]
            : []),
        {
            ...(actions.deletesForGood
                ? { label: 'Delete…', hint: 'Deletes the chat and its history for good.' }
                : {
                      label: 'Delete (removes it from the list)',
                      hint: 'The app cannot bring it back; the SAYA engine still keeps it.',
                      disabled: row.isOpen && !canClose,
                  }),
            onSelect: () => actions.onDelete(id),
        },
    ]
    return (
        <li className="saya-session" data-active={active} data-status={row.status} data-depth={0}>
            {editing ? (
                <TitleEditor
                    title={row.title}
                    onDone={title => {
                        setEditing(false)
                        if (title !== undefined) actions.onRename(id, title)
                    }}
                />
            ) : (
                <button
                    type="button"
                    className="saya-session-open"
                    aria-current={active ? 'true' : undefined}
                    disabled={disabled}
                    title={
                        row.updatedAt ? `${row.title} (${relativeTime(row.updatedAt)})` : row.title
                    }
                    onClick={() => actions.onOpen(id)}
                >
                    <span className="saya-session-title">{row.title}</span>
                    {/* After the title for screen readers; drawn first (see .saya-status). */}
                    <StatusBadge status={row.status} />
                    {row.bypass && (
                        <span
                            className="saya-badge"
                            data-tone="warning"
                            title="Bypass permissions is on"
                        >
                            Bypass
                        </span>
                    )}
                    {row.branch && (
                        <span
                            className="saya-session-branch"
                            title={`Worktree branch ${row.branch}`}
                        >
                            <GitBranch size={11} aria-hidden="true" />
                            <span>{row.branch}</span>
                        </span>
                    )}
                    {showFolder && <span className="saya-session-folder">{baseName(row.cwd)}</span>}
                    {snippet && <Snippet text={snippet} query={found!.query} />}
                </button>
            )}
            <Menu
                align="end"
                trigger={
                    <IconButton label={`Actions for ${row.title}`} icon={Ellipsis} size={14} />
                }
                items={items}
            />
        </li>
    )
}

/** Inline rename: Enter or leaving the field saves, Escape cancels. An empty title restores the original. */
function TitleEditor({
    title,
    onDone,
}: {
    title: string
    onDone: (title: string | undefined) => void
}) {
    const finished = useRef(false)
    const end = (value: string | undefined) => {
        if (finished.current) return
        finished.current = true
        onDone(value)
    }
    return (
        <input
            className="saya-session-edit"
            aria-label="Chat name"
            defaultValue={title}
            maxLength={120}
            // eslint-disable-next-line jsx-a11y/no-autofocus
            autoFocus
            onFocus={event => event.target.select()}
            onBlur={event => end(event.target.value)}
            onKeyDown={event => {
                if (event.key === 'Enter') end(event.currentTarget.value)
                else if (event.key === 'Escape') end(undefined)
            }}
        />
    )
}
