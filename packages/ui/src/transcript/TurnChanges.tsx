import { relativeTo } from '../utils/paths'
import type { TurnFile } from '../state/turn-changes'

type Props = {
    files: readonly TurnFile[]
    /** The chat's folder: paths inside it are shown relative to it. */
    folder?: string
    /** Opens a file in the Changes pane. Absent: the names are plain text. */
    onOpen?: (path: string) => void
}

/** What a finished turn edited: the files with +/- counts, each opening in the Changes pane. */
export function TurnChanges({ files, folder, onOpen }: Props) {
    if (files.length === 0) return null
    return (
        <section className="saya-turn-changes" aria-label="Changes this turn">
            <h3 className="saya-turn-changes-title">
                {`${files.length} ${files.length === 1 ? 'file' : 'files'} changed`}
            </h3>
            <ul>
                {files.map(file => {
                    const name = relativeTo(file.path, folder)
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
                            {onOpen ? (
                                <button
                                    type="button"
                                    className="saya-turn-changes-file"
                                    title={file.path}
                                    onClick={() => onOpen(file.path)}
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
