import { ChevronDown, ChevronRight, GitBranchPlus, SquarePen } from 'lucide-react'
import { useState } from 'react'
import { IconButton } from '../primitives'
import type { FolderGroup } from '../state/sidebar-model'
import { SessionList } from './SessionList'
import type { RowActions, WorktreeActions } from './types'

type Props = {
    group: FolderGroup
    activeId: string | undefined
    disabled: boolean
    canLoad: boolean
    canClose: boolean
    /** Rows are shown even while collapsed when a search matches them. */
    forceOpen: boolean
    onNew: (cwd: string) => void
    worktree?: WorktreeActions | undefined
    actions: RowActions
}

/** A folder's heading (collapsible, with "new chat here") and its chats, newest first. */
export function WorkspaceSection({
    group,
    activeId,
    disabled,
    canLoad,
    canClose,
    forceOpen,
    onNew,
    worktree,
    actions,
}: Props) {
    const [collapsed, setCollapsed] = useState(false)
    const shown = forceOpen || !collapsed
    const Chevron = shown ? ChevronDown : ChevronRight
    return (
        <section className="saya-workspace" aria-label={`Folder ${group.name}`}>
            <div className="saya-workspace-head">
                <button
                    type="button"
                    className="saya-workspace-toggle"
                    aria-expanded={shown}
                    title={group.cwd}
                    onClick={() => setCollapsed(value => !value)}
                >
                    <span>{group.name}</span>
                    <Chevron size={12} aria-hidden="true" />
                </button>
                {worktree?.isRepo(group.cwd) && (
                    <IconButton
                        label={`New chat in ${group.name} in a worktree`}
                        hint="The project's Git hooks are not run."
                        icon={GitBranchPlus}
                        size={14}
                        disabled={disabled}
                        onClick={() => worktree.onNew(group.cwd)}
                    />
                )}
                <IconButton
                    label={`New chat in ${group.name}`}
                    icon={SquarePen}
                    size={14}
                    disabled={disabled}
                    onClick={() => onNew(group.cwd)}
                />
            </div>
            {shown && (
                <SessionList
                    rows={group.sessions}
                    activeId={activeId}
                    disabled={disabled}
                    canLoad={canLoad}
                    canClose={canClose}
                    empty="No chats yet."
                    actions={actions}
                />
            )}
        </section>
    )
}
