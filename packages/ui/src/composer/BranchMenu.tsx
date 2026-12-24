import { ChevronDown, GitBranch } from 'lucide-react'
import { useState } from 'react'
import type { GitWriteHost } from '../panel/host-types'
import { Menu, type MenuItem } from '../primitives'
import { NameBranchDialog } from './NameBranchDialog'
import { useBranch } from './useBranch'

type Props = {
    write: GitWriteHost | undefined
    cwd: string
    /** A turn is running: the working tree is in use, so the branch cannot change. */
    running: boolean
    onNotice: (text: string) => void
    /** Absent: the host cannot make worktrees. */
    onWorktree?: (() => void) | undefined
}

const WAIT = 'Wait for the chat to finish before switching.'
const NO_HOOKS = "The project's Git hooks are not run."

/**
 * The folder's current branch, with its local branches, "New branch…" and, where the shell can,
 * a new worktree. Hidden outside a Git folder. The host refuses a switch over uncommitted changes.
 */
export function BranchMenu({ write, cwd, running, onNotice, onWorktree }: Props) {
    const { current, branches, load, change } = useBranch(write, cwd, onNotice)
    const [naming, setNaming] = useState(false)
    if (!write || !current) return null
    const items: MenuItem[] = [
        ...branches.map(name => ({
            label: name,
            disabled: name === current || running,
            hint: running ? WAIT : name === current ? 'The current branch' : NO_HOOKS,
            onSelect: () => void change(host => host.switchBranch(cwd, name)),
        })),
        {
            label: 'New branch…',
            disabled: running,
            hint: running ? WAIT : NO_HOOKS,
            onSelect: () => setNaming(true),
        },
        ...(onWorktree
            ? [{ label: 'Work in a new worktree', hint: NO_HOOKS, onSelect: onWorktree }]
            : []),
    ]
    return (
        <>
            <Menu
                side="top"
                items={items}
                onOpenChange={open => open && void load()}
                trigger={
                    <button
                        type="button"
                        className="saya-picker-button"
                        aria-label={`Branch: ${current}`}
                        title={current}
                    >
                        <GitBranch size={13} aria-hidden="true" />
                        <span>{current}</span>
                        <ChevronDown size={12} aria-hidden="true" />
                    </button>
                }
            />
            {naming && (
                <NameBranchDialog
                    onCancel={() => setNaming(false)}
                    onCreate={name => {
                        setNaming(false)
                        void change(host => host.newBranch(cwd, name))
                    }}
                />
            )}
        </>
    )
}
