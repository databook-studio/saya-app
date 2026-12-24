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
    /** A refusal from the host (git said no), shown above the composer. */
    onNotice(text: string): void
}

type Props = {
    place: Place | undefined
    host: ChatHost | undefined
    folder: string
    /** The chat has a session. */
    started: boolean
    running: boolean
}

/** Folder and branch, side by side at the left of the bar under the composer. */
export function PlaceControls({ place, host, folder, started, running }: Props) {
    if (!folder) return null
    return (
        <>
            <FolderMenu
                folder={folder}
                recent={place?.recent ?? []}
                started={started || place === undefined}
                onFolder={path => place?.onFolder(path)}
                onChoose={place?.onChoose}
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
