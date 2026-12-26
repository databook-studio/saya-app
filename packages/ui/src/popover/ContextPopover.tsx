import * as Popover from '@radix-ui/react-popover'
import type { SessionDetails } from '@saya/acp-client'
import { Brain, Folder, FolderOpen, GitBranch, NotebookText } from 'lucide-react'
import type { ReactNode } from 'react'
import { useRoot } from '../primitives'
import type { UsageView } from '../state/types'
import { baseName, isChatFolder } from '../utils/format'
import { EngineDetails } from './EngineDetails'
import { useHostFacts, type FactsHost } from './useHostFacts'
import { UsageMeter } from './UsageMeter'

type Props = {
    open: boolean
    onOpenChange: (open: boolean) => void
    /** The button that anchors and toggles the popover. */
    children: ReactNode
    folder: string
    usage: UsageView | undefined
    host: FactsHost
    /** What the engine says the chat loaded. Absent: only what the host can tell. */
    details?: SessionDetails | undefined
    /** Opens a file of the folder in the Files pane. Absent: files are listed, not opened. */
    onOpenFile?: ((path: string) => void) | undefined
}

/**
 * Environment (folder, git branch, each only when the host can tell) and context: the total the
 * engine reported and, when it offers it, what the chat loaded (estimated parts, instruction
 * files, skills, memory).
 */
export function ContextPopover({
    open,
    onOpenChange,
    children,
    folder,
    usage,
    host,
    details,
    onOpenFile,
}: Props) {
    const container = useRoot()
    const facts = useHostFacts(open, folder, host)
    return (
        <Popover.Root open={open} onOpenChange={onOpenChange}>
            <Popover.Trigger asChild>{children}</Popover.Trigger>
            <Popover.Portal container={container}>
                <Popover.Content
                    className="saya-popover"
                    align="end"
                    sideOffset={6}
                    aria-label="Environment and context"
                >
                    <h3>Environment</h3>
                    <div className="saya-popover-row">
                        <Folder size={16} aria-hidden="true" />
                        {isChatFolder(folder) ? (
                            <span title={folder}>This chat’s own folder</span>
                        ) : (
                            <>
                                <span title={folder}>{baseName(folder)}</span>
                                <span className="saya-mono">{folder}</span>
                            </>
                        )}
                    </div>
                    {host.revealPath && (
                        <button
                            type="button"
                            className="saya-popover-row"
                            onClick={() => host.revealPath?.(folder)}
                        >
                            <FolderOpen size={16} aria-hidden="true" />
                            Show in file manager
                        </button>
                    )}
                    {facts?.branch && (
                        <div className="saya-popover-row">
                            <GitBranch size={16} aria-hidden="true" />
                            <span className="saya-mono">{facts.branch}</span>
                        </div>
                    )}
                    {!details &&
                        facts?.files.map(file => (
                            <div key={file} className="saya-popover-row">
                                <NotebookText size={16} aria-hidden="true" />
                                <span className="saya-mono">{file}</span>
                            </div>
                        ))}
                    <hr />
                    <h3>Context</h3>
                    {usage && usage.size > 0 ? (
                        <UsageMeter usage={usage} />
                    ) : (
                        <p className="saya-empty">The engine has not reported usage yet.</p>
                    )}
                    {details ? (
                        <EngineDetails details={details} onOpenFile={onOpenFile} />
                    ) : (
                        <button
                            type="button"
                            className="saya-popover-row"
                            disabled
                            title="Memory is not available here yet."
                        >
                            <Brain size={16} aria-hidden="true" />
                            Memory
                        </button>
                    )}
                </Popover.Content>
            </Popover.Portal>
        </Popover.Root>
    )
}
