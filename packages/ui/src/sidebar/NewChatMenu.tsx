import { SquarePen } from 'lucide-react'
import { useState } from 'react'
import { Menu, type MenuItem } from '../primitives'
import { baseName } from '../utils/format'
import type { WorktreeActions } from './types'

type Props = {
    recent: readonly string[]
    disabled: boolean
    /** Present when the host can choose a folder. */
    onChooseFolder: (() => void) | undefined
    onNewIn: (cwd: string) => void
    /** Present when a chat can be started without a folder. */
    onNoFolder?: (() => void) | undefined
    worktree: WorktreeActions | undefined
    /** Counts up each time the new-chat shortcut is used. */
    openSignal: number
    shortcut: string
}

/** "New chat": a menu of recent folders and "Choose folder…". The shortcut opens the same menu. */
export function NewChatMenu({
    recent,
    disabled,
    onChooseFolder,
    onNewIn,
    onNoFolder,
    worktree,
    openSignal,
    shortcut,
}: Props) {
    const [open, setOpen] = useState(false)
    const [signal, setSignal] = useState(openSignal)
    if (signal !== openSignal) {
        setSignal(openSignal)
        if (!disabled) setOpen(true)
    }
    const items: MenuItem[] = [
        ...(onNoFolder
            ? [{ label: 'Without a folder', takesFocus: true, onSelect: onNoFolder }]
            : []),
        // The new chat's box takes the focus, so that typing starts it.
        ...recent.map(cwd => ({
            label: baseName(cwd),
            hint: cwd,
            takesFocus: true,
            onSelect: () => onNewIn(cwd),
        })),
        ...(worktree
            ? recent
                  .filter(cwd => worktree.isRepo(cwd))
                  .map(cwd => ({
                      label: `${baseName(cwd)} in a worktree`,
                      hint: "A separate copy of the repository on its own branch. The project's Git hooks are not run.",
                      takesFocus: true,
                      onSelect: () => worktree.onNew(cwd),
                  }))
            : []),
        ...(onChooseFolder ? [{ label: 'Choose folder…', onSelect: onChooseFolder }] : []),
    ]
    return (
        <Menu
            open={open && !disabled}
            onOpenChange={setOpen}
            trigger={
                <button
                    type="button"
                    className="saya-nav-row"
                    disabled={disabled || items.length === 0}
                    title={`New chat (${shortcut})`}
                >
                    <SquarePen size={16} aria-hidden="true" />
                    New chat
                </button>
            }
            items={items}
        />
    )
}
