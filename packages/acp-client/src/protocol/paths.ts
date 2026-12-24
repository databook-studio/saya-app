/**
 * The engine resolves folders the way the system does, and Windows answers with a
 * `\\?\C:\...` form. It names the same folder; nobody should read it, and it would not compare
 * equal to the folder the person picked.
 */
export function plainPath(path: string): string {
    if (path.startsWith('\\\\?\\UNC\\')) return `\\\\${path.slice(8)}`
    return /^\\\\\?\\[A-Za-z]:\\/.test(path) ? path.slice(4) : path
}
