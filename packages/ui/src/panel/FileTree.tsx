import { ChevronDown, ChevronRight, File, Folder } from 'lucide-react'
import { useState } from 'react'
import type { FilesHost } from './host-types'
import { useLoad } from './useLoad'

type Props = {
    files: FilesHost
    cwd: string
    /** Workspace-relative folder; '' is the root. */
    dir: string
    depth: number
    /** A new number reads the folder again. */
    refresh?: number | undefined
    onOpenFile: (path: string) => void
}

const join = (dir: string, name: string) => (dir ? `${dir}/${name}` : name)

/** One folder level, loaded when shown. Subfolders open on demand. */
export function FileTree({ files, cwd, dir, depth, refresh, onOpenFile }: Props) {
    const listing = useLoad(() => files.list(cwd, dir), `${cwd}\0${dir}`, refresh)
    const [open, setOpen] = useState<ReadonlySet<string>>(new Set())
    if (listing.state === 'loading') return <p className="saya-empty">Loading…</p>
    if (listing.state === 'error') return <p className="saya-empty">{listing.message}</p>
    const { entries, truncated } = listing.data
    if (entries.length === 0 && depth === 0)
        return <p className="saya-empty">This folder is empty.</p>
    const toggle = (path: string) =>
        setOpen(prev => {
            const next = new Set(prev)
            if (!next.delete(path)) next.add(path)
            return next
        })
    return (
        <ul className="saya-tree" aria-label={depth === 0 ? 'Files' : undefined}>
            {entries.map(entry => {
                const path = join(dir, entry.name)
                const expanded = entry.dir && open.has(path)
                const Icon = entry.dir ? Folder : File
                return (
                    <li key={path}>
                        <button
                            type="button"
                            className="saya-tree-row"
                            aria-expanded={entry.dir ? expanded : undefined}
                            style={{
                                paddingLeft: `calc(var(--saya-space-sm) + ${depth * 0.875}rem)`,
                            }}
                            onClick={() => (entry.dir ? toggle(path) : onOpenFile(path))}
                        >
                            {entry.dir ? (
                                expanded ? (
                                    <ChevronDown size={14} aria-hidden="true" />
                                ) : (
                                    <ChevronRight size={14} aria-hidden="true" />
                                )
                            ) : (
                                <span className="saya-tree-gap" aria-hidden="true" />
                            )}
                            <Icon size={14} aria-hidden="true" />
                            <span>{entry.name}</span>
                        </button>
                        {expanded && (
                            <FileTree
                                files={files}
                                cwd={cwd}
                                dir={path}
                                depth={depth + 1}
                                refresh={refresh}
                                onOpenFile={onOpenFile}
                            />
                        )}
                    </li>
                )
            })}
            {truncated && (
                <li className="saya-empty">{`Showing the first ${entries.length} entries.`}</li>
            )}
        </ul>
    )
}
