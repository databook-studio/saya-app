import { ChevronLeft } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { ChatHost } from '../components/types'
import type { PaneId } from '../frame'
import { IconButton } from '../primitives'
import { changedFiles, toolsInOrder } from '../state/selectors'
import type { JobsApi } from '../state/extensions'
import type { SessionView } from '../state/types'
import { ActivityPane } from './ActivityPane'
import { isChatFolder } from '../utils/format'
import { ChangesPane, type ChangeRequest } from './ChangesPane'
import { FilesPane } from './FilesPane'
import { JobsPane } from './JobsPane'
import { Launcher } from './Launcher'
import { PanelHeader } from './PanelHeader'
import { PreviewPane } from './PreviewPane'
import { availablePanes, PANE_META } from './panes'
import { TasksPane } from './TasksPane'
import { TerminalPane } from './TerminalPane'
import { useTerminals } from './useTerminals'

type Props = {
    open: boolean
    pane: PaneId | null
    session: SessionView | undefined
    /** Copies the files of a chat without a folder somewhere. */
    saveFiles?: ((folder: string) => void) | undefined
    /** The optional host members decide which panes exist. */
    host?: ChatHost
    /** The chat's job calls; absent when the engine has none or no chat is open. */
    jobs?: JobsApi | undefined
    /** The chat's working folder, the root of Files, Changes and Terminal. */
    folder?: string
    /** Show this file when the Files pane opens (see `FilesPane`). */
    fileRequest?: { path: string; seq: number } | undefined
    /** Counts the times files were put back (see `FilesPane.refresh`). */
    filesPutBack?: number | undefined
    /** Bring this edited file into view when Changes opens. */
    changeRequest?: ChangeRequest | undefined
    /** A comment on a diff line, for the composer. */
    onComment?: ((text: string) => void) | undefined
    onOpenPane: (pane: PaneId) => void
    onLauncher: () => void
    onExpand: () => void
    onHide: () => void
    /** The drag handle that resizes the panel. */
    resizer: ReactNode
}

/** Counts finished turns: the working-tree list is read again each time one ends. */
function useTurnsEnded(session: SessionView | undefined): number {
    const [ended, setEnded] = useState(0)
    const status = session?.turn.status
    const before = useRef(status)
    useEffect(() => {
        if (before.current !== 'idle' && before.current !== undefined && status === 'idle') {
            setEnded(n => n + 1)
        }
        before.current = status
    }, [status])
    return ended
}

/** The right panel: a launcher when empty, otherwise one pane of the open chat. */
export function RightPanel({
    open,
    pane,
    session,
    host,
    saveFiles,
    jobs,
    folder,
    fileRequest,
    filesPutBack = 0,
    changeRequest,
    onComment,
    onOpenPane,
    onLauncher,
    onExpand,
    onHide,
    resizer,
}: Props) {
    const meta = pane ? PANE_META[pane] : undefined
    const touched = useTurnsEnded(session) + filesPutBack
    const sessions = useTerminals(host?.terminal)
    // Keep a terminal alive once opened, even while another pane is showing.
    const [terminalOpened, setTerminalOpened] = useState(false)
    if (pane === 'terminal' && !terminalOpened) setTerminalOpened(true)
    const root = folder ?? session?.cwd ?? ''
    const reveal = host?.revealPath
    return (
        <aside className="saya-panel" aria-label="Side panel" hidden={!open}>
            <PanelHeader
                pane={pane}
                onClosePane={onLauncher}
                onLauncher={onLauncher}
                onExpand={onExpand}
                onHide={onHide}
            />
            <div className="saya-panel-body">
                {pane === null || !meta ? (
                    <Launcher panes={availablePanes({ ...host, jobs })} onOpen={onOpenPane} />
                ) : (
                    <div className="saya-pane-head">
                        <IconButton label="Back to panes" icon={ChevronLeft} onClick={onLauncher} />
                        <h2>{meta.title}</h2>
                    </div>
                )}
                {pane !== null && pane !== 'terminal' && (
                    <div
                        className={
                            pane === 'preview'
                                ? 'saya-pane-content saya-pane-preview'
                                : 'saya-pane-content'
                        }
                    >
                        {pane === 'preview' && host?.preview && (
                            <PreviewPane host={host.preview} visible={open} />
                        )}
                        {pane === 'changes' && (
                            <ChangesPane
                                files={changedFiles(session)}
                                request={changeRequest}
                                from={
                                    root
                                        ? {
                                              folder: root,
                                              files: host?.files,
                                              onOpenInEditor: host?.openInEditor,
                                          }
                                        : undefined
                                }
                                ship={host?.ship}
                                lastCommit={host?.git?.write?.lastCommit}
                                git={
                                    host?.git && root
                                        ? {
                                              host: host.git,
                                              folder: root,
                                              refreshKey: touched,
                                              onComment,
                                          }
                                        : undefined
                                }
                            />
                        )}
                        {pane === 'tasks' && <TasksPane entries={session?.plan ?? []} />}
                        {pane === 'jobs' &&
                            (jobs ? (
                                <JobsPane
                                    api={jobs}
                                    visible={open}
                                    busy={session?.turn.status !== 'idle'}
                                />
                            ) : (
                                <p className="saya-empty">Open a chat to see its jobs.</p>
                            ))}
                        {pane === 'activity' && (
                            <ActivityPane
                                tools={toolsInOrder(session)}
                                settled={session?.turn.status === 'idle'}
                            />
                        )}
                        {pane === 'files' && host?.files && root && (
                            <FilesPane
                                files={host.files}
                                folder={root}
                                onReveal={reveal}
                                onOpenInEditor={host.openInEditor}
                                request={fileRequest}
                                refresh={touched}
                                onSave={
                                    saveFiles && isChatFolder(root)
                                        ? () => saveFiles(root)
                                        : undefined
                                }
                            />
                        )}
                    </div>
                )}
                {host?.terminal && sessions && terminalOpened && root && (
                    <div
                        className="saya-pane-content saya-pane-terminal"
                        hidden={pane !== 'terminal'}
                    >
                        <TerminalPane
                            host={host.terminal}
                            sessions={sessions}
                            folder={root}
                            hidden={pane !== 'terminal'}
                        />
                    </div>
                )}
            </div>
            {resizer}
        </aside>
    )
}
