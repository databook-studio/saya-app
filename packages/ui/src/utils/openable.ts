import types from './openable.json'

const EXTENSIONS = new Set(types.extensions)
const NAMES = new Set(types.names)

/**
 * Whether a file is a document, image, code or media type that the host hands to the default
 * app. Anything else is only shown in the file manager. The host checks again: its answer counts.
 */
export function openable(path: string): boolean {
    const name = (path.split(/[\\/]/).pop() ?? '').toLowerCase()
    const dot = name.lastIndexOf('.')
    return NAMES.has(name) || (dot > 0 && EXTENSIONS.has(name.slice(dot + 1)))
}
