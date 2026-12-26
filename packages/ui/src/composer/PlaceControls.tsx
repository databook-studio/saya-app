import type { ChatHost } from '../components/types'
import { BranchMenu } from './BranchMenu'
import { FolderMenu } from './FolderMenu'

/** What the shell lets the composer bar do about folders and worktrees. */
export interface Place {
    /** The folders the sidebar lists. */
    recent: readonly string[]
    /** Starts the new chat in a folder. */
    onFolder(folder: string): void
    /** Absent: the host cannot choose a folder. */
    onChoose?: (() => void) | undefined
    /** Starts a new chat in its own worktree of a repository. Absent: no worktrees. */
    onWorktree?: ((repo: string) => void) | undefined
    /** Starts the new chat without a folder. Absent: a folder is always needed. */
    onNone?: (() => void) | undefined
    /** What can be done with the files of a chat without a folder. */
    files?: { onShow?: ((folder: string) => void) | undefined; onSave(folder: string): void }
    /** A refusal from the host (git said no), shown above the composer. */
    onNotice(text: string): void
}

type Props = {
    place: Place | undefined
    host: ChatHost | undefined
    folder: string
    /** The chat has a session. */
    started: boolean
    /** The chat works in the shell's own folder, or will: there is no branch to show. */
    noFolder?: boolean
    running: boolean
}

/** Folder and branch, side by side at the left of the bar under the composer. */
export function PlaceControls({ place, host, folder, started, running, noFolder }: Props) {
    if (noFolder)
        return (
            <FolderMenu
                folder={folder}
                noFolder
                recent={place?.recent ?? []}
                started={started}
                onFolder={path => place?.onFolder(path)}
                onChoose={place?.onChoose}
                files={place?.files}
            />
        )
    if (!folder) return null
    return (
        <>
            <FolderMenu
                folder={folder}
                recent={place?.recent ?? []}
                started={started || place === undefined}
                onFolder={path => place?.onFolder(path)}
                onChoose={place?.onChoose}
                onNone={place?.onNone}
            />
            <BranchMenu
                write={host?.git?.write}
                cwd={folder}
                running={running}
                onNotice={text => place?.onNotice(text)}
                onWorktree={
                    place?.onWorktree && host?.worktrees
                        ? () => place.onWorktree?.(folder)
                        : undefined
                }
            />
        </>
    )
}
