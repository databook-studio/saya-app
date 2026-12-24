// Minimal, strict reader for the engine's .tar.gz: yields only regular files and directories whose
// names are in the allowed set. Anything else (symlinks, traversal, extras) is refused.
import { gunzipSync } from 'node:zlib'

const field = (buf, from, len) => buf.toString('utf8', from, from + len).replace(/\0.*$/s, '')

function paxPath(body) {
    for (const line of body.toString('utf8').split('\n')) {
        const m = /^\d+ path=(.*)$/.exec(line)
        if (m) return m[1]
    }
    return undefined
}

/** Returns Map(name -> Buffer) of the regular files; throws on any entry outside `allowed`. */
export function readEngineTar(gz, { dir, allowed, maxBytes }) {
    const tar = gunzipSync(gz, { maxOutputLength: maxBytes })
    const files = new Map()
    let pos = 0
    let nextName
    while (pos + 512 <= tar.length) {
        const h = tar.subarray(pos, pos + 512)
        if (h.every(b => b === 0)) break
        const type = String.fromCharCode(h[156] || 0x30)
        const size = Number.parseInt(field(h, 124, 12).trim() || '0', 8)
        if (!Number.isSafeInteger(size) || size < 0) throw new Error('corrupt archive header')
        const body = tar.subarray(pos + 512, pos + 512 + size)
        if (body.length !== size) throw new Error('truncated archive')
        pos += 512 + Math.ceil(size / 512) * 512
        if (type === 'x') {
            nextName = paxPath(body) ?? nextName
            continue
        }
        if (type === 'g') continue
        const prefix = field(h, 345, 155)
        const name = nextName ?? (prefix ? `${prefix}/${field(h, 0, 100)}` : field(h, 0, 100))
        nextName = undefined
        const clean = name.replace(/\/$/, '')
        const ok = (type === '0' && allowed.has(clean)) || (type === '5' && clean === dir)
        if (!ok) throw new Error(`unexpected archive entry: ${name} (type ${type})`)
        if (type === '0') files.set(clean, Buffer.from(body))
    }
    return files
}
