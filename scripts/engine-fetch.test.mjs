import { mkdtempSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { downloadEngine, fetchEngine, hostTriple, sha256Of, sidecarName } from './engine-fetch.mjs'
import { engineArchive, makeTarGz, serve, sha } from './engine-test-support.mjs'

/** Windows has no executable bit: there a file runs by its name. */
function expectExecutable(path, bits) {
    if (process.platform !== 'win32') expect(statSync(path).mode & 0o777 & bits).toBe(bits)
}

function fixture(contents = 'engine-bytes') {
    const dir = mkdtempSync(join(tmpdir(), 'engine-fetch-'))
    const bin = join(dir, 'saya-local')
    writeFileSync(bin, contents)
    const sha256 = createHash('sha256').update(contents).digest('hex')
    const lockPath = join(dir, 'engine.lock')
    writeFileSync(
        lockPath,
        JSON.stringify({
            version: '0.5.8',
            commit: 'abc',
            build: 'no-default-features',
            targets: { 'aarch64-apple-darwin': { sha256 } },
        })
    )
    return { dir, bin, lockPath, outDir: join(dir, 'out/binaries'), sha256 }
}

describe('engine-fetch', () => {
    it('installs a binary whose sha256 matches the lock, executable, under the sidecar name', () => {
        const f = fixture()
        const result = fetchEngine({ ...f, triple: 'aarch64-apple-darwin' })
        expect(result.target).toBe(join(f.outDir, 'saya-engine-aarch64-apple-darwin'))
        expect(readFileSync(result.target, 'utf8')).toBe('engine-bytes')
        expectExecutable(result.target, 0o111)
        expect(result).toMatchObject({ version: '0.5.8', build: 'no-default-features' })
    })

    it('refuses a mismatching binary and writes nothing', () => {
        const f = fixture()
        writeFileSync(f.bin, 'tampered')
        expect(() => fetchEngine({ ...f, triple: 'aarch64-apple-darwin' })).toThrow(
            /sha256 mismatch/
        )
        let written = []
        try {
            written = readdirSync(f.outDir)
        } catch {
            written = []
        }
        expect(written).toEqual([])
    })

    it('refuses a target the lock does not pin', () => {
        const f = fixture()
        expect(() => fetchEngine({ ...f, triple: 'x86_64-unknown-linux-gnu' })).toThrow(/no sha256/)
    })

    it('replaces an older sidecar in place', () => {
        const f = fixture()
        mkdirSync(f.outDir, { recursive: true })
        writeFileSync(join(f.outDir, 'saya-engine-aarch64-apple-darwin'), 'old')
        fetchEngine({ ...f, triple: 'aarch64-apple-darwin' })
        expect(readFileSync(join(f.outDir, 'saya-engine-aarch64-apple-darwin'), 'utf8')).toBe(
            'engine-bytes'
        )
        expect(readdirSync(f.outDir)).toEqual(['saya-engine-aarch64-apple-darwin'])
    })

    it('maps platforms to target triples and names the Windows sidecar with .exe', () => {
        expect(hostTriple('darwin', 'arm64')).toBe('aarch64-apple-darwin')
        expect(hostTriple('linux', 'x64')).toBe('x86_64-unknown-linux-gnu')
        expect(hostTriple('win32', 'x64')).toBe('x86_64-pc-windows-msvc')
        expect(() => hostTriple('plan9', 'mips')).toThrow()
        expect(sidecarName('x86_64-pc-windows-msvc')).toBe('saya-engine-x86_64-pc-windows-msvc.exe')
    })

    it('the committed engine.lock pins the version, commit, build and a sha256', () => {
        const lock = JSON.parse(readFileSync(new URL('../engine.lock', import.meta.url), 'utf8'))
        expect(lock).toMatchObject({
            version: '0.5.11',
            commit: 'ec80133b',
            build: 'no-default-features',
        })
        for (const triple of [
            'aarch64-apple-darwin',
            'x86_64-apple-darwin',
            'x86_64-pc-windows-msvc',
            'x86_64-unknown-linux-gnu',
            'aarch64-unknown-linux-gnu',
        ]) {
            expect(lock.targets[triple].sha256, triple).toMatch(/^[0-9a-f]{64}$/)
            expect(lock.targets[triple].archiveSha256, triple).toMatch(/^[0-9a-f]{64}$/)
        }
        expect(sha256Of(fileURLToPath(new URL('../engine.lock', import.meta.url)))).toMatch(
            /^[0-9a-f]{64}$/
        )
    })
})

const TRIPLE = 'aarch64-apple-darwin'
const VERSION = '0.5.9'

async function release(opts = {}) {
    const bin = opts.bin ?? 'engine-bytes'
    const archive = opts.archive ?? engineArchive(VERSION, TRIPLE, bin)
    const dir = mkdtempSync(join(tmpdir(), 'engine-dl-'))
    const lockPath = join(dir, 'engine.lock')
    writeFileSync(
        lockPath,
        JSON.stringify({
            version: VERSION,
            commit: 'abc',
            build: 'no-default-features',
            source: `v${VERSION}`,
            targets: {
                [TRIPLE]: {
                    sha256: opts.binSha ?? sha(bin),
                    archiveSha256: opts.archiveSha ?? sha(archive),
                },
            },
        })
    )
    const path = `/v${VERSION}/saya-engine-${VERSION}-${TRIPLE}.tar.gz`
    const server = await serve({ [path]: archive, ...(opts.routes ?? {}) })
    const outDir = join(dir, 'out')
    const run = (extra = {}) =>
        downloadEngine({ lockPath, outDir, triple: TRIPLE, baseUrl: server.url, ...extra })
    const written = () => {
        try {
            return readdirSync(outDir)
        } catch {
            return []
        }
    }
    return { run, server, outDir, written, path }
}

describe('engine-fetch download', () => {
    it('installs the released engine, executable, after both hashes match', async () => {
        const r = await release()
        const result = await r.run()
        expect(readFileSync(join(r.outDir, `saya-engine-${TRIPLE}`), 'utf8')).toBe('engine-bytes')
        expectExecutable(result.target, 0o755)
        expect(r.written()).toEqual([`saya-engine-${TRIPLE}`])
        expect(result).toMatchObject({ version: VERSION, build: 'no-default-features' })
        await r.server.close()
    })

    it('refuses a wrong archive sha256 and writes nothing', async () => {
        const r = await release({ archiveSha: 'a'.repeat(64) })
        await expect(r.run()).rejects.toThrow(/archive sha256 mismatch/)
        expect(r.written()).toEqual([])
        await r.server.close()
    })

    it('refuses a wrong binary sha256 and writes nothing', async () => {
        const r = await release({ binSha: 'b'.repeat(64) })
        await expect(r.run()).rejects.toThrow(/sha256 mismatch/)
        expect(r.written()).toEqual([])
        await r.server.close()
    })

    it.each([
        ['path traversal', { name: '../evil', data: 'x' }],
        ['an extra entry', { name: `saya-engine-${VERSION}-${TRIPLE}/extra`, data: 'x' }],
        [
            'a symlink',
            { name: `saya-engine-${VERSION}-${TRIPLE}/link`, type: '2', link: '/etc/passwd' },
        ],
    ])('refuses an archive with %s', async (_label, entry) => {
        const archive = engineArchive(VERSION, TRIPLE, 'engine-bytes', [entry])
        const r = await release({ archive })
        await expect(r.run()).rejects.toThrow(/unexpected archive entry/)
        expect(r.written()).toEqual([])
        await r.server.close()
    })

    it('refuses an archive without the binary', async () => {
        const archive = makeTarGz([
            { name: `saya-engine-${VERSION}-${TRIPLE}/README.md`, data: 'r' },
        ])
        const r = await release({ archive })
        await expect(r.run()).rejects.toThrow(/missing .*saya/)
        expect(r.written()).toEqual([])
        await r.server.close()
    })

    it('refuses an oversize archive', async () => {
        const r = await release()
        await expect(r.run({ maxArchiveBytes: 64 })).rejects.toThrow(/exceeds/)
        expect(r.written()).toEqual([])
        await r.server.close()
    })

    it('names the URL when the release is missing', async () => {
        const r = await release()
        const lock = JSON.parse(readFileSync(join(r.outDir, '..', 'engine.lock'), 'utf8'))
        writeFileSync(
            join(r.outDir, '..', 'engine.lock'),
            JSON.stringify({ ...lock, version: '9.9.9' })
        )
        await expect(r.run()).rejects.toThrow(
            new RegExp(`404.*${r.server.url}/v9\\.9\\.9/saya-engine-9\\.9\\.9-${TRIPLE}\\.tar\\.gz`)
        )
        await r.server.close()
    })

    it('follows an https-only redirect policy: refuses a redirect to http', async () => {
        const r = await release({
            routes: { '/v0.5.9/r': { status: 302, headers: { location: 'http://127.0.0.1:1/x' } } },
        })
        await r.server.close()
        const server = await serve({
            [r.path]: { status: 302, headers: { location: 'http://127.0.0.1:1/x' } },
        })
        await expect(r.run({ baseUrl: server.url })).rejects.toThrow(/redirect/)
        expect(r.written()).toEqual([])
        await server.close()
    })

    it('SAYA_ENGINE_BIN style local install is unchanged without archiveSha256', () => {
        const f = fixture()
        expect(fetchEngine({ ...f, triple: TRIPLE }).sha256).toBe(f.sha256)
    })
})
