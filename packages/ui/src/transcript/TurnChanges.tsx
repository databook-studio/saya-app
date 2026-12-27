import { documentKind } from '../composer/document-kind'
import { isAbsolute, relativeTo } from '../utils/paths'
import type { TurnFile } from '../state/turn-changes'

type Props = {
    files: readonly TurnFile[]
    /** The chat's folder: paths inside it are shown relative to it. */
    folder?: string
    /** Opens a file in the Changes pane. Absent: the names are plain text. */
    onOpen?: ((path: string) => void) | undefined
    /** Opens a file inside the folder, by its path there, in the Files pane. */
    onOpenFile?: ((path: string) => void) | undefined
}

/**
 * What a finished turn edited: the files with +/- counts. Each opens in the Changes pane; a
 * document, or any file where there is no such pane, in the Files pane.
 */
export function TurnChanges({ files, folder, onOpen, onOpenFile }: Props) {
    if (files.length === 0) return null
    return (
        <section className="saya-turn-changes" aria-label="Changes this turn">
            <h3 className="saya-turn-changes-title">
                {`${files.length} ${files.length === 1 ? 'file' : 'files'} changed`}
            </h3>
            <ul>
                {files.map(file => {
                    const name = relativeTo(file.path, folder)
                    // Unchanged: it is not in the folder, so the Files pane cannot show it.
                    const inside = name !== file.path || !isAbsolute(name)
                    const asFile = onOpenFile && inside ? () => onOpenFile(name) : undefined
                    const asChange = onOpen && (() => onOpen(file.path))
                    const open = documentKind(name) ? (asFile ?? asChange) : (asChange ?? asFile)
                    const body = (
                        <>
                            <span className="saya-mono">{name}</span>
                            <span className="saya-counts">
                                <span data-tone="add">{`+${file.added}`}</span>
                                <span data-tone="del">{`−${file.removed}`}</span>
                            </span>
                        </>
                    )
                    return (
                        <li key={file.path}>
                            {open ? (
                                <button
                                    type="button"
                                    className="saya-turn-changes-file"
                                    title={file.path}
                                    onClick={open}
                                >
                                    {body}
                                </button>
                            ) : (
                                <span className="saya-turn-changes-file" title={file.path}>
                                    {body}
                                </span>
                            )}
                        </li>
                    )
                })}
            </ul>
        </section>
    )
}
