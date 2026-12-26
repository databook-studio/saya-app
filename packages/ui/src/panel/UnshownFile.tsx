import { ExternalLink } from 'lucide-react'
import { documentKind } from '../composer/document-kind'
import { sizeLabel } from '../composer/file-attach'
import { joinPath } from '../utils/paths'
import { openable } from '../utils/openable'
import type { FilesHost } from './host-types'
import { useLoad } from './useLoad'

type Props = {
    path: string
    size?: number | undefined
    /** Opens it with the system's app, where that is possible. */
    onOpen?: (() => void) | undefined
}

/** A file that is not text, instead of its bytes: what it is, its size and a way to open it. */
export function UnshownFile({ path, size, onOpen }: Props) {
    const kind = documentKind(path)
    return (
        <div className="saya-unshown">
            <p className="saya-empty">
                {[
                    kind ? `${kind} document` : 'Not a text file',
                    ...(size === undefined ? [] : [sizeLabel(size)]),
                ].join(' · ')}
            </p>
            {onOpen && (
                <button
                    type="button"
                    className="saya-btn"
                    aria-label={`Open ${path}`}
                    onClick={onOpen}
                >
                    <ExternalLink size={14} aria-hidden="true" /> Open
                </button>
            )}
        </div>
    )
}

/** How the panes reach a file of the folder. */
export interface FolderFiles {
    folder: string
    files?: FilesHost | undefined
    onOpenInEditor?: ((absolute: string) => void) | undefined
}

/** The same for a file of the folder known only by its path: its size is asked for. */
export function UnshownInFolder({
    path,
    from,
    refreshKey,
}: {
    path: string
    from: FolderFiles
    refreshKey: number
}) {
    const { folder, files, onOpenInEditor } = from
    const read = useLoad(
        async () => (await files?.read(folder, path))?.size,
        `${folder}\0${path}`,
        refreshKey
    )
    const absolute = joinPath(folder, path)
    // One that is gone, or not there yet, has nothing to open.
    const there = read.state === 'ready' && onOpenInEditor && openable(absolute)
    return (
        <UnshownFile
            path={path}
            size={read.state === 'ready' ? read.data : undefined}
            onOpen={there ? () => onOpenInEditor(absolute) : undefined}
        />
    )
}
