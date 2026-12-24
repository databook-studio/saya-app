import { useEffect, useState } from 'react'
import { describe } from '../panel/useLoad'
import { useCopy } from '../transcript/useCopy'
import { openable } from '../utils/openable'

/** What a host found: `ready` would open, `opened` did, `missing` is not written yet. */
export type EngineFileState = 'ready' | 'opened' | 'missing'

export type FileHost = {
    openInEditor?: ((path: string) => void) | undefined
    /**
     * Opens a file the engine keeps outside the chat's folder; with `checkOnly` it only says
     * whether it could. Rejects with the reason when it will not. Absent: only the path is offered.
     */
    openEngineFile?: ((path: string, checkOnly: boolean) => Promise<EngineFileState>) | undefined
}

const inside = (path: string, folder: string) =>
    folder !== '' &&
    (path.startsWith(`${folder}/`) || path.startsWith(`${folder}\\`)) &&
    !/(^|[\\/])\.\.([\\/]|$)/.test(path.slice(folder.length))

type Props = {
    path: string
    /** The chat's folder: the host opens only what is in it with `openInEditor`. */
    folder: string
    host: FileHost
    /** The words on the open button, and what the two buttons are about. */
    openLabel: string
    subject: string
}

/**
 * Opens a file where the host can, and always lets its path be copied. The host is asked once;
 * give it a `key` that changes when the file may have appeared.
 */
export function FileActions({ path, folder, host, openLabel, subject }: Props) {
    const { copied, copy } = useCopy(() => path)
    const local = inside(path, folder)
    const engine = local ? undefined : host.openEngineFile
    const [missing, setMissing] = useState(false)
    const [refused, setRefused] = useState<string>()
    const [failed, setFailed] = useState<string>()

    useEffect(() => {
        if (!engine) return
        let live = true
        engine(path, true).then(
            state => live && setMissing(state === 'missing'),
            error => live && setRefused(describe(error))
        )
        return () => {
            live = false
        }
    }, [engine, path])

    const open = () => {
        setFailed(undefined)
        if (!engine) return host.openInEditor?.(path)
        engine(path, false).then(
            state => setMissing(state === 'missing'),
            error => setFailed(describe(error))
        )
    }
    const offered = local ? host.openInEditor !== undefined && openable(path) : engine !== undefined
    const note = refused ?? failed ?? (missing ? 'Nothing saved yet' : undefined)

    return (
        <span className="saya-file-actions">
            {offered && !refused && (
                <button
                    type="button"
                    className="saya-btn"
                    aria-label={openLabel.includes(subject) ? openLabel : `${openLabel} ${subject}`}
                    disabled={missing}
                    onClick={open}
                >
                    {openLabel}
                </button>
            )}
            <button
                type="button"
                className="saya-btn"
                data-variant="ghost"
                aria-label={`Copy path of ${subject}`}
                onClick={copy}
            >
                {copied ? 'Copied' : 'Copy path'}
            </button>
            {note && (
                <span role="status" className="saya-field-hint">
                    {note}
                </span>
            )}
        </span>
    )
}
