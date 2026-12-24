// Minimal, strict reader for the engine's .zip (Windows): yields only the expected files of the one
// expected folder. Links, encryption, zip64, traversal and lying headers are refused.
import { crc32, inflateRawSync } from 'node:zlib'

const END = 0x06054b50
const CENTRAL = 0x02014b50
const LOCAL = 0x04034b50
const MAX_ENTRIES = 64
const ALL_ONES = 0xffffffff

const corrupt = () => new Error('corrupt archive')

/** The end record must close the file, and the directory must sit right before it. */
function directory(zip) {
    const lowest = Math.max(0, zip.length - 22 - 0xffff)
    for (let at = zip.length - 22; at >= lowest; at--) {
        if (zip.readUInt32LE(at) !== END || at + 22 + zip.readUInt16LE(at + 20) !== zip.length)
            continue
        const count = zip.readUInt16LE(at + 10)
        const size = zip.readUInt32LE(at + 12)
        const start = zip.readUInt32LE(at + 16)
        if (count === 0xffff || size === ALL_ONES || start === ALL_ONES)
            throw new Error('zip64 archives are not accepted')
        const oneDisk = zip.readUInt32LE(at + 4) === 0 && zip.readUInt16LE(at + 8) === count
        if (!oneDisk || count > MAX_ENTRIES || start + size !== at) throw corrupt()
        return { count, start }
    }
    throw corrupt()
}

function entryAt(zip, at) {
    if (at + 46 > zip.length || zip.readUInt32LE(at) !== CENTRAL) throw corrupt()
    const [nameLength, extra, comment] = [28, 30, 32].map(o => zip.readUInt16LE(at + o))
    return {
        unix: zip.readUInt16LE(at + 4) >> 8 === 3,
        flags: zip.readUInt16LE(at + 8),
        method: zip.readUInt16LE(at + 10),
        crc: zip.readUInt32LE(at + 16),
        packed: zip.readUInt32LE(at + 20),
        size: zip.readUInt32LE(at + 24),
        attributes: zip.readUInt32LE(at + 38),
        offset: zip.readUInt32LE(at + 42),
        rawName: zip.subarray(at + 46, at + 46 + nameLength),
        next: at + 46 + nameLength + extra + comment,
    }
}

function check(entry) {
    if (entry.flags & 0x2041) throw new Error('encrypted entries are not accepted')
    if ([entry.packed, entry.size, entry.offset].includes(ALL_ONES))
        throw new Error('zip64 entries are not accepted')
    const kind = (entry.attributes >>> 16) & 0o170000
    const link = entry.unix && ![0, 0o100000, 0o040000].includes(kind)
    if (link || entry.attributes & 0x400) throw new Error('links are not accepted')
    if (entry.method !== 0 && entry.method !== 8)
        throw new Error(`unsupported compression method ${entry.method}`)
}

/** The entry's content, after its own header agreed with the directory's. */
function content(zip, entry, end) {
    const at = entry.offset
    if (at + 30 > end || zip.readUInt32LE(at) !== LOCAL) throw corrupt()
    const nameEnd = at + 30 + zip.readUInt16LE(at + 26)
    const from = nameEnd + zip.readUInt16LE(at + 28)
    if (!zip.subarray(at + 30, nameEnd).equals(entry.rawName) || from + entry.packed > end)
        throw corrupt()
    const data = zip.subarray(from, from + entry.packed)
    let bytes = data
    if (entry.method === 8) {
        try {
            bytes = inflateRawSync(data, { maxOutputLength: entry.size || 1 })
        } catch {
            throw corrupt()
        }
    }
    if (bytes.length !== entry.size) throw new Error('corrupt archive: wrong size')
    if (crc32(bytes) !== entry.crc) throw new Error('corrupt archive: wrong checksum')
    return Buffer.from(bytes)
}

/**
 * Returns Map(name -> Buffer) of the files, names with `/`; throws on any entry outside `allowed`
 * (full names, all under `dir`), so nothing absolute, on a drive or going up gets through.
 */
export function readEngineZip(zip, { dir, allowed, maxBytes, maxEntryBytes }) {
    const { count, start } = directory(zip)
    const files = new Map()
    const seen = new Set()
    let at = start
    let total = 0
    for (let i = 0; i < count; i++) {
        const entry = entryAt(zip, at)
        at = entry.next
        check(entry)
        // The published archive is written on Windows, so either separator may appear.
        const name = entry.rawName.toString('utf8').replaceAll('\\', '/')
        const folder = name === `${dir}/` && entry.size === 0
        if (!folder && !allowed.has(name)) throw new Error(`unexpected archive entry: ${name}`)
        if (seen.has(name.toLowerCase())) throw new Error(`archive entry appears twice: ${name}`)
        seen.add(name.toLowerCase())
        if (folder) continue
        total += entry.size
        if (entry.size > maxEntryBytes || total > maxBytes)
            throw new Error(`archive entry too large: ${name}`)
        files.set(name, content(zip, entry, start))
    }
    return files
}
