import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { downloadEngine } from './engine-download.mjs'
import { makeZip, serve, sha } from './engine-test-support.mjs'
import { readEngineZip } from './engine-zip.mjs'

const dir = 'saya-engine-1.0.0-x86_64-pc-windows-msvc'
const allowed = new Set([`${dir}/saya.exe`, `${dir}/README.md`])
const bin = { name: `${dir}/saya.exe`, data: 'engine-bytes'.repeat(100) }
const readme = { name: `${dir}/README.md`, data: 'readme', method: 0 }
const read = (zip, limits = {}) =>
    readEngineZip(zip, { dir, allowed, maxBytes: 1 << 20, maxEntryBytes: 1 << 20, ...limits })
const texts = files => [...files].map(([name, bytes]) => [name, bytes.toString()])

describe('readEngineZip', () => {
    it('reads deflated and stored files, with either separator', () => {
        const files = read(
            makeZip([
                { name: `${dir}/`, method: 0, attributes: 0x10 },
                { ...bin, name: `${dir}\\saya.exe` },
                readme,
            ])
        )
        expect(texts(files)).toEqual([
            [bin.name, bin.data],
            [readme.name, readme.data],
        ])
    })

    it.each([
        ['a path out of the folder', `${dir}/../saya.exe`],
        ['a path with .. and backslashes', `${dir}\\..\\..\\saya.exe`],
        ['an absolute path', '/saya.exe'],
        ['a UNC path', '\\\\host\\share\\saya.exe'],
        ['a drive path', 'C:\\saya.exe'],
        ['another folder', 'other/saya.exe'],
        ['a file that is not expected', `${dir}/extra.dll`],
        ['a folder inside', `${dir}/sub/`],
        ['an alternate stream', `${dir}/saya.exe:x`],
    ])('refuses %s', (_, name) => {
        expect(() => read(makeZip([bin, { name }]))).toThrow(/unexpected archive entry/)
    })

    it('refuses the same name twice, whatever its case or separator', () => {
        for (const name of [bin.name, `${dir}\\saya.exe`, `${dir}/SAYA.exe`])
            expect(() => read(makeZip([bin, { ...bin, name }]))).toThrow(/twice|unexpected/)
    })

    it.each([
        ['an encrypted entry', { flags: 1 }, /encrypted/],
        ['another compression', { method: 12 }, /compression/],
        ['a symlink', { madeBy: 3 << 8, attributes: 0o120777 * 0x10000 }, /link/],
        ['a reparse point', { attributes: 0x400 }, /link/],
        ['a zip64 size', { size: 0xffffffff }, /zip64/],
        ['a wrong checksum', { crc: 1 }, /checksum/],
        ['a size smaller than the content', { size: 3 }, /corrupt|size/],
        ['a size larger than the content', { size: 5000 }, /size/],
        ['two different names', { localName: `${dir}/sayb.exe` }, /corrupt/],
    ])('refuses %s', (_, lie, message) => {
        expect(() => read(makeZip([{ ...bin, ...lie }]))).toThrow(message)
    })

    it('bounds one entry and all of them together', () => {
        expect(() => read(makeZip([bin]), { maxEntryBytes: 100 })).toThrow(/too large/)
        expect(() => read(makeZip([bin, readme]), { maxBytes: 1201 })).toThrow(/too large/)
    })

    it('refuses bytes that are not a whole zip', () => {
        const good = makeZip([bin])
        for (const bad of [
            Buffer.from('not a zip'),
            good.subarray(0, good.length - 1),
            good.subarray(10),
            Buffer.concat([Buffer.from('x'), good]),
        ])
            expect(() => read(bad)).toThrow(/corrupt/)
    })
})

describe('installing the Windows engine from its zip', () => {
    const triple = 'x86_64-pc-windows-msvc'
    const install = async entries => {
        const zip = makeZip(entries)
        const work = mkdtempSync(join(tmpdir(), 'engine-zip-test-'))
        const lockPath = join(work, 'engine.lock')
        writeFileSync(
            lockPath,
            JSON.stringify({
                version: '1.0.0',
                targets: { [triple]: { sha256: sha(bin.data), archiveSha256: sha(zip) } },
            })
        )
        const server = await serve({ [`/v1.0.0/${dir}.zip`]: zip })
        const outDir = join(work, 'out')
        try {
            await downloadEngine({
                lockPath,
                outDir,
                triple,
                sidecar: 'saya.exe',
                baseUrl: server.url,
            })
            return { files: readdirSync(outDir), bytes: readFileSync(join(outDir, 'saya.exe')) }
        } finally {
            await server.close()
            rmSync(work, { recursive: true, force: true })
        }
    }

    it('works on every system, with no other program', async () => {
        const done = await install([bin, readme, { name: `${dir}/LICENSE`, data: 'l' }])
        expect(done.files).toEqual(['saya.exe'])
        expect(done.bytes.toString()).toBe(bin.data)
    })

    it('refuses an archive without the binary', async () => {
        await expect(install([readme])).rejects.toThrow(/missing/)
    })
})
