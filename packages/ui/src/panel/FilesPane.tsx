import { joinPath } from '../utils/paths'
import { ChevronLeft } from 'lucide-react'
import { useState } from 'react'
import { FileTree } from './FileTree'
import { FileViewer } from './FileViewer'
import type { FilesHost } from './host-types'

type Props = {
    files: FilesHost
    folder: string
    onReveal?: (absolute: string) => void
    onOpenInEditor?: (absolute: string) => void
    /** Opens this file (relative to the folder); a new `seq` asks again for the same path. */
    request?: { path: string; seq: number } | undefined
    /** A new number reads what is shown again: files were made, changed or put back. */
    refresh?: number | undefined
    /** Present for a chat without a folder of its own choosing: copies its files somewhere. */
    onSave?: (() => void) | undefined
}

/** The workspace tree; a file opens in a read-only viewer in place of the tree. */
export function FilesPane(props: Props) {
    const { files, folder, onReveal, onOpenInEditor, request, refresh, onSave } = props
    const [openPath, setOpenPath] = useState<string | null>(request?.path ?? null)
    const [seen, setSeen] = useState(request)
    if (request !== seen) {
        setSeen(request)
        if (request) setOpenPath(request.path)
    }
    if (openPath !== null) {
        return (
            <>
                <button
                    type="button"
                    className="saya-btn saya-file-back"
                    data-variant="ghost"
                    onClick={() => setOpenPath(null)}
                >
                    <ChevronLeft size={14} aria-hidden="true" />
                    Back to files
                </button>
                <FileViewer
                    path={openPath}
                    absolute={joinPath(folder, openPath)}
                    read={() => files.read(folder, openPath)}
                    refresh={refresh}
                    onReveal={onReveal}
                    onOpenInEditor={onOpenInEditor}
                />
            </>
        )
    }
    return (
        <>
            {onSave && (
                <button type="button" className="saya-btn" onClick={onSave}>
                    Save files to a folder…
                </button>
            )}
            <FileTree
                files={files}
                cwd={folder}
                dir=""
                depth={0}
                refresh={refresh}
                onOpenFile={setOpenPath}
            />
        </>
    )
}
