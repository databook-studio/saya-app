// Test support for engine-fetch: a tiny ustar writer and a local archive server. No real network.
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { crc32, deflateRawSync, gzipSync } from 'node:zlib'

export const sha = bytes => createHash('sha256').update(bytes).digest('hex')

function header(name, size, type, link = '') {
    const h = Buffer.alloc(512)
    h.write(name, 0, 100)
    h.write('0000644\0', 100)
    h.write('0000000\0', 108)
    h.write('0000000\0', 116)
    h.write(`${size.toString(8).padStart(11, '0')}\0`, 124)
    h.write('00000000000\0', 136)
    h.write('        ', 148)
    h.write(type, 156)
    h.write(link, 157, 100)
    h.write('ustar\0', 257)
    h.write('00', 263)
    h.write(
        `${h
            .reduce((a, b) => a + b, 0)
            .toString(8)
            .padStart(6, '0')}\0 `,
        148
    )
    return h
}

/** entries: [{ name, data?, type? ('0' file, '5' dir, '2' symlink), link? }] -> .tar.gz bytes */
export function makeTarGz(entries) {
    const parts = []
    for (const { name, data = '', type = '0', link } of entries) {
        const body = Buffer.from(data)
        parts.push(header(name, type === '0' ? body.length : 0, type, link))
        if (type === '0' && body.length) {
            parts.push(body, Buffer.alloc((512 - (body.length % 512)) % 512))
        }
    }
    parts.push(Buffer.alloc(1024))
    return gzipSync(Buffer.concat(parts))
}

export function engineArchive(version, triple, bin, extra = []) {
    const dir = `saya-engine-${version}-${triple}`
    return makeTarGz([
        { name: `${dir}/`, type: '5' },
        { name: `${dir}/saya`, data: bin },
        { name: `${dir}/README.md`, data: 'readme' },
        { name: `${dir}/LICENSE`, data: 'license' },
        { name: `${dir}/SECURITY.md`, data: 'security' },
        ...extra,
    ])
}

/** Serves { '/path': Buffer | {status, headers} } on 127.0.0.1; returns { url, close, hits }. */
export async function serve(routes) {
    const hits = []
    const server = createServer((req, res) => {
        hits.push(req.url)
        const r = routes[req.url]
        if (!r) return res.writeHead(404).end('nope')
        if (Buffer.isBuffer(r)) return res.writeHead(200).end(r)
        res.writeHead(r.status, r.headers ?? {}).end()
    })
    await new Promise(ok => server.listen(0, '127.0.0.1', ok))
    return {
        url: `http://127.0.0.1:${server.address().port}`,
        hits,
        close: () => new Promise(ok => server.close(ok)),
    }
}

/**
 * entries: [{ name, data?, method? (8 deflate, 0 stored), flags?, madeBy?, attributes?, crc?,
 * size?, localName? }] -> .zip bytes. The overrides write a header that lies.
 */
export function makeZip(entries) {
    const locals = []
    const central = []
    let offset = 0
    for (const e of entries) {
        const data = Buffer.from(e.data ?? '')
        const method = e.method ?? 8
        const packed = method === 8 ? deflateRawSync(data) : data
        const name = Buffer.from(e.name)
        const localName = Buffer.from(e.localName ?? e.name)
        // The fields both headers share: flags, method, time, date, crc, sizes, name length.
        const common = (h, at, nameLength) => {
            h.writeUInt16LE(e.flags ?? 0, at)
            h.writeUInt16LE(method, at + 2)
            h.writeUInt32LE((e.crc ?? crc32(data)) >>> 0, at + 8)
            h.writeUInt32LE(packed.length, at + 12)
            h.writeUInt32LE(e.size ?? data.length, at + 16)
            h.writeUInt16LE(nameLength, at + 20)
        }
        const local = Buffer.alloc(30)
        local.writeUInt32LE(0x04034b50, 0)
        common(local, 6, localName.length)
        const record = Buffer.alloc(46)
        record.writeUInt32LE(0x02014b50, 0)
        record.writeUInt16LE(e.madeBy ?? 20, 4)
        common(record, 8, name.length)
        record.writeUInt32LE((e.attributes ?? 0) >>> 0, 38)
        record.writeUInt32LE(offset, 42)
        locals.push(local, localName, packed)
        central.push(record, name)
        offset += 30 + localName.length + packed.length
    }
    const directory = Buffer.concat(central)
    const end = Buffer.alloc(22)
    end.writeUInt32LE(0x06054b50, 0)
    end.writeUInt16LE(entries.length, 8)
    end.writeUInt16LE(entries.length, 10)
    end.writeUInt32LE(directory.length, 12)
    end.writeUInt32LE(offset, 16)
    return Buffer.concat([...locals, directory, end])
}
