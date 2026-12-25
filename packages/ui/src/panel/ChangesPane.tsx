import { useEffect, useRef } from 'react'
import type { ChangedFile } from '../state/selectors'
import { ShipBar, type ShipHost } from '../ship'
import { DiffView } from '../transcript/DiffView'
import { GitChanges } from './GitChanges'
import type { GitCommit, GitHost } from './host-types'

const STATUS_NOTE = {
    pending: 'Waiting for approval',
    in_progress: 'In progress',
    completed: '',
    failed: 'Not applied',
} as const

/** Asks the pane to bring one of this chat's edited files into view. */
export interface ChangeRequest {
    path: string
    seq: number
}

type Props = {
    files: readonly ChangedFile[]
    /** A file to bring into view (from the transcript's change card or a cut-off diff). */
    request?: ChangeRequest | undefined
    /** Present: "Push branch" and "Create PR" for the folder (needs `git`). */
    ship?: ShipHost | undefined
    lastCommit?: ((cwd: string) => Promise<GitCommit | null>) | undefined
    /** Present when the host can read git: adds the real working tree. */
    git?: {
        host: GitHost
        folder: string
        refreshKey: number
        onComment?: ((text: string) => void) | undefined
    }
}

/** What the engine edited in this chat (with diffs), and the folder's real git changes. */
export function ChangesPane({ files, git, request, ship, lastCommit }: Props) {
    return (
        <>
            {git && (
                <GitChanges
                    key={git.folder}
                    git={git.host}
                    folder={git.folder}
                    refreshKey={git.refreshKey}
                    onComment={git.onComment}
                    footer={
                        ship && <ShipBar ship={ship} folder={git.folder} lastCommit={lastCommit} />
                    }
                />
            )}
            {git && <h3>This chat</h3>}
            {files.length === 0 ? (
                <p className="saya-empty">
                    No files were changed in this chat.
                    {git &&
                        ' Changes made by commands are not counted here: they are listed under Working tree, if there are any.'}
                </p>
            ) : (
                <ul className="saya-activity" aria-label="Changed files">
                    {files.map((file, i) => (
                        <ChatFile
                            key={`${file.toolId}:${file.path}:${i}`}
                            file={file}
                            request={request}
                        />
                    ))}
                </ul>
            )}
        </>
    )
}

function ChatFile({ file, request }: { file: ChangedFile; request: ChangeRequest | undefined }) {
    const ref = useRef<HTMLLIElement>(null)
    const asked = request?.path === file.path
    const seq = request?.seq
    useEffect(() => {
        if (asked) ref.current?.scrollIntoView?.({ block: 'nearest' })
    }, [asked, seq])
    return (
        <li ref={ref} className="saya-file" data-focused={asked ? 'true' : undefined}>
            {STATUS_NOTE[file.status] && <p className="saya-empty">{STATUS_NOTE[file.status]}</p>}
            <DiffView
                path={file.path}
                oldText={file.oldText}
                newText={file.newText}
                limit={Infinity}
            />
        </li>
    )
}
