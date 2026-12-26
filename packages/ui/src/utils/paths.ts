import { plainPath } from '@saya/acp-client'

const windows = (path: string) => /^([A-Za-z]:|\\\\)/.test(path)

/** Whether a path starts from a root, on any system. */
export const isAbsolute = (path: string): boolean => path.startsWith('/') || windows(path)

/** A folder and a `/`-separated path inside it, joined the way the folder is written. */
export function joinPath(folder: string, relative: string): string {
    const separator = windows(folder) ? '\\' : '/'
    return `${folder.replace(/[\\/]$/, '')}${separator}${relative.split('/').join(separator)}`
}

/** `path` as it reads from inside `folder`; unchanged when it is not in it. */
export function relativeTo(path: string, folder: string | undefined): string {
    if (!folder) return path
    // Windows takes either slash and ignores case; elsewhere both mean something.
    const anyCase = windows(folder)
    const same = (text: string) => {
        const plain = plainPath(text)
        return anyCase ? plain.replace(/\\/g, '/').toLowerCase() : plain
    }
    const root = `${same(folder).replace(/\/$/, '')}/`
    if (!same(path).startsWith(root)) return path
    const rest = plainPath(path).slice(root.length)
    return anyCase ? rest.replace(/\\/g, '/') : rest
}
