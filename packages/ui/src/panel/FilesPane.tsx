import { joinPath } from '../utils/paths'
import { ChevronLeft } from 'lucide-react'
import { useState } from 'react'
import { IconButton } from '../primitives'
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
}

/** The workspace tree; a file opens in a read-only viewer in place of the tree. */
export function FilesPane({ files, folder, onReveal, onOpenInEditor, request }: Props) {
    const [openPath, setOpenPath] = useState<string | null>(request?.path ?? null)
    const [seen, setSeen] = useState(request)
    if (request !== seen) {
        setSeen(request)
        if (request) setOpenPath(request.path)
    }
    if (openPath !== null) {
        return (
            <>
                <IconButton
                    label="Back to files"
                    icon={ChevronLeft}
                    onClick={() => setOpenPath(null)}
                />
                <FileViewer
                    path={openPath}
                    absolute={joinPath(folder, openPath)}
                    read={() => files.read(folder, openPath)}
                    onReveal={onReveal}
                    onOpenInEditor={onOpenInEditor}
                />
            </>
        )
    }
    return <FileTree files={files} cwd={folder} dir="" depth={0} onOpenFile={setOpenPath} />
}
